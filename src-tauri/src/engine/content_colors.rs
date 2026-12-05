// SPDX-License-Identifier: MIT OR Apache-2.0
use super::*;
use lopdf::content::{Content, Operation};
use lopdf::{Dictionary, Document, Object, ObjectId, Stream};
use std::collections::HashSet;

const TAG: &[u8] = b"JerrivellPreserveColor";
const CONTENT_LIMIT: usize = 32 * 1024 * 1024;

#[derive(Clone, Copy, Default)]
struct Color<'a> {
    space: Option<&'a Operation>,
    value: Option<&'a Operation>,
}

#[derive(Clone, Copy, Default)]
struct PaintColors<'a> {
    fill: Color<'a>,
    stroke: Color<'a>,
    soft_mask: Option<&'a Operation>,
    character_spacing: f32,
}

struct ColorOperators {
    fill: Vec<Operation>,
    stroke: Vec<Operation>,
    soft_mask: Option<Operation>,
    character_spacing: f32,
}

pub(super) struct ContentColors(Vec<ColorOperators>);

fn color_error(message: impl std::fmt::Display) -> String {
    format!("CONTENT_INVALID: 无法保留本页的原始颜色或字距：{message}")
}

fn is_text_show(operator: &str) -> bool {
    matches!(operator, "Tj" | "TJ" | "'" | "\"")
}

fn character_spacing(operand: Option<&Object>) -> Result<f32, String> {
    let value = operand
        .and_then(|value| value.as_float().ok())
        .filter(|value| value.is_finite())
        .ok_or_else(|| color_error("原文字距指令无效。"))?;
    Ok(value)
}

fn read_document(bytes: &[u8]) -> Result<(Document, ObjectId), String> {
    let document = Document::load_mem_with_options(
        bytes,
        lopdf::LoadOptions::with_max_decompressed_size(MAX_FILE_BYTES as usize),
    )
    .map_err(color_error)?;
    let page = *document
        .get_pages()
        .get(&1)
        .ok_or_else(|| color_error("无法定位页面。"))?;
    Ok((document, page))
}

fn read_stream(document: &Document, id: ObjectId, limit: usize) -> Result<Vec<u8>, String> {
    document
        .get_object(id)
        .and_then(Object::as_stream)
        .and_then(|stream| stream.decompressed_content_with_limit(limit))
        .map_err(color_error)
}

fn save(document: &mut Document) -> Result<Vec<u8>, String> {
    document.prune_objects();
    let mut result = export::LimitedBuffer {
        bytes: Vec::new(),
        limit: MAX_FILE_BYTES as usize,
    };
    document.save_to(&mut result).map_err(color_error)?;
    Ok(result.bytes)
}

fn add_stream(document: &mut Document, operations: Vec<Operation>) -> Result<Object, String> {
    let bytes = Content { operations }.encode().map_err(color_error)?;
    let mut stream = Stream::new(Dictionary::new(), bytes);
    stream.compress().map_err(color_error)?;
    Ok(Object::Reference(document.add_object(stream)))
}

fn replace_streams(
    document: &mut Document,
    page: ObjectId,
    streams: Vec<Object>,
) -> Result<(), String> {
    let contents = if let [stream] = streams.as_slice() {
        stream.clone()
    } else {
        Object::Array(streams)
    };
    document
        .get_dictionary_mut(page)
        .map_err(color_error)?
        .set("Contents", contents);
    Ok(())
}

fn tag_name(index: usize) -> Vec<u8> {
    [TAG, index.to_string().as_bytes()].concat()
}

fn tag_index(operation: &Operation) -> Option<usize> {
    let [Object::Name(name)] = operation.operands.as_slice() else {
        return None;
    };
    if operation.operator != "BMC" {
        return None;
    }
    std::str::from_utf8(name.strip_prefix(TAG)?)
        .ok()?
        .parse()
        .ok()
}

fn update_color<'a>(color: &mut Color<'a>, operation: &'a Operation) {
    match operation.operator.as_str() {
        "rg" | "RG" | "g" | "G" => *color = Color::default(),
        "k" | "K" => {
            *color = Color {
                space: None,
                value: Some(operation),
            }
        }
        "cs" | "CS" => {
            let simple = matches!(
                operation.operands.as_slice(),
                [Object::Name(name)] if matches!(name.as_slice(), b"DeviceRGB" | b"DeviceGray")
            );
            *color = Color {
                space: (!simple).then_some(operation),
                value: None,
            };
        }
        // A prior k/K also selects DeviceCMYK, without a separate cs/CS.
        "sc" | "SC" | "scn" | "SCN" if color.space.is_some() || color.value.is_some() => {
            color.value = Some(operation)
        }
        _ => {}
    }
}

fn instructions(color: Color<'_>) -> Vec<Operation> {
    match (color.space, color.value) {
        (Some(space), value) => std::iter::once(space).chain(value).cloned().collect(),
        (None, Some(value)) => {
            // Bundle the implicit CMYK space with its most recent components.
            let operator = match value.operator.as_str() {
                "sc" | "scn" => "k",
                "SC" | "SCN" => "K",
                operator => operator,
            };
            vec![Operation::new(operator, value.operands.clone())]
        }
        (None, None) => Vec::new(),
    }
}

fn soft_mask_names(document: &Document, page: ObjectId) -> Result<HashSet<Vec<u8>>, String> {
    let resources =
        super::content_artwork::inherited(document, page, b"Resources").map_err(color_error)?;
    let states = resources
        .and_then(|resources| resources.as_dict().ok())
        .and_then(|resources| resources.get_deref(b"ExtGState", document).ok())
        .and_then(|states| states.as_dict().ok());
    Ok(states
        .into_iter()
        .flat_map(|states| states.iter())
        .filter_map(|(name, state)| {
            document
                .dereference(state)
                .ok()?
                .1
                .as_dict()
                .ok()?
                .has(b"SMask")
                .then(|| name.clone())
        })
        .collect())
}

impl ContentColors {
    /// PDFium currently serializes only RGB/gray object colors when it regenerates
    /// a dirty stream and omits Tc. Mark affected paint operations so their
    /// color and character spacing can be restored after native editing.
    pub(super) fn prepare(bytes: &[u8]) -> Result<Option<(Vec<u8>, Self)>, String> {
        let (mut document, page) = read_document(bytes)?;
        let ids = document.get_page_contents(page);
        let mut streams = Vec::with_capacity(ids.len());
        let mut needs_preparation = false;
        let mut remaining = CONTENT_LIMIT;
        for id in &ids {
            let stream = read_stream(&document, *id, remaining)?;
            remaining = remaining.saturating_sub(stream.len());
            needs_preparation |= stream
                .split(|byte| byte.is_ascii_whitespace() || b"\0()<>[]{}/%".contains(byte))
                .any(|token| {
                    matches!(
                        token,
                        b"k" | b"K" | b"cs" | b"CS" | b"BI" | b"sh" | b"gs" | b"Tc" | b"\""
                    )
                });
            streams.push(stream);
        }
        if !needs_preparation {
            return Ok(None);
        }

        let mut contents: Vec<_> = streams
            .iter()
            .map(|stream| Content::decode_strict(stream).map_err(color_error))
            .collect::<Result<_, _>>()?;
        let preserved_artwork =
            super::content_artwork::preserve_artwork(&mut document, page, &mut contents)
                .map_err(color_error)?;
        let soft_masks = soft_mask_names(&document, page)?;
        let mut slots = Vec::new();
        let mut current = PaintColors::default();
        let mut saved = Vec::new();
        let mut tagged_streams = Vec::with_capacity(contents.len());
        for content in &contents {
            let mut tagged = Vec::new();
            for operation in content.operations.iter() {
                let text_show = is_text_show(&operation.operator);
                let (fill, stroke) = match operation.operator.as_str() {
                    "q" => {
                        saved.push(current);
                        (false, false)
                    }
                    "Q" => {
                        current = saved.pop().unwrap_or_default();
                        (false, false)
                    }
                    "k" | "rg" | "g" | "cs" | "sc" | "scn" => {
                        update_color(&mut current.fill, operation);
                        (false, false)
                    }
                    "K" | "RG" | "G" | "CS" | "SC" | "SCN" => {
                        update_color(&mut current.stroke, operation);
                        (false, false)
                    }
                    "gs" => {
                        if matches!(operation.operands.as_slice(), [Object::Name(name)] if soft_masks.contains(name))
                        {
                            current.soft_mask = Some(operation);
                        }
                        (false, false)
                    }
                    "Tc" => {
                        current.character_spacing = character_spacing(operation.operands.first())?;
                        (false, false)
                    }
                    "\"" => {
                        current.character_spacing = character_spacing(operation.operands.get(1))?;
                        (true, true)
                    }
                    "Do" | "B" | "B*" | "b" | "b*" => (true, true),
                    "f" | "F" | "f*" => (true, false),
                    "S" | "s" => (false, true),
                    _ => (text_show, text_show),
                };
                if tag_index(operation).is_some() {
                    return Err(color_error("页面含有冲突的颜色标记。"));
                }
                let colors = ColorOperators {
                    fill: if fill {
                        instructions(current.fill)
                    } else {
                        Vec::new()
                    },
                    stroke: if stroke {
                        instructions(current.stroke)
                    } else {
                        Vec::new()
                    },
                    soft_mask: if fill || stroke {
                        current.soft_mask.cloned()
                    } else {
                        None
                    },
                    character_spacing: if text_show {
                        current.character_spacing
                    } else {
                        0.0
                    },
                };
                if colors.fill.is_empty()
                    && colors.stroke.is_empty()
                    && colors.soft_mask.is_none()
                    && colors.character_spacing == 0.0
                {
                    tagged.push(operation.clone());
                } else {
                    tagged.push(Operation::new(
                        "BMC",
                        vec![Object::Name(tag_name(slots.len()))],
                    ));
                    tagged.push(operation.clone());
                    tagged.push(Operation::new("EMC", vec![]));
                    slots.push(colors);
                }
            }
            tagged_streams.push(tagged);
        }
        if slots.is_empty() && !preserved_artwork {
            return Ok(None);
        }
        let contents = tagged_streams
            .into_iter()
            .map(|ops| add_stream(&mut document, ops))
            .collect::<Result<Vec<_>, _>>()?;
        replace_streams(&mut document, page, contents)?;
        Ok(Some((save(&mut document)?, Self(slots))))
    }

    pub(super) fn restore(self, bytes: &[u8]) -> Result<Vec<u8>, String> {
        let (mut document, page) = read_document(bytes)?;
        let soft_masks = if self.0.iter().any(|colors| colors.soft_mask.is_some()) {
            soft_mask_names(&document, page)?
        } else {
            HashSet::new()
        };
        let mut remaining = CONTENT_LIMIT;
        let mut streams = Vec::new();
        for id in document.get_page_contents(page) {
            let stream = read_stream(&document, id, remaining)?;
            remaining = remaining.saturating_sub(stream.len());
            let operations = Content::decode_strict(&stream)
                .map_err(color_error)?
                .operations;
            let mut restored = Vec::with_capacity(operations.len());
            let mut current = 0;
            while current < operations.len() {
                let Some(index) = tag_index(&operations[current]) else {
                    restored.push(operations[current].clone());
                    current += 1;
                    continue;
                };
                let colors = self
                    .0
                    .get(index)
                    .ok_or_else(|| color_error("颜色标记无效。"))?;
                let end = operations[current + 1..]
                    .iter()
                    .position(|op| op.operator == "EMC")
                    .map(|end| current + 1 + end)
                    .ok_or_else(|| color_error("颜色标记不完整。"))?;
                let tagged = &operations[current + 1..end];
                if tagged
                    .iter()
                    .any(|op| matches!(op.operator.as_str(), "BMC" | "BDC"))
                {
                    return Err(color_error("颜色标记结构发生变化。"));
                }
                // Regenerated objects begin with their own q. An untouched
                // stream still has the original color setters and just needs
                // its temporary tags removed.
                if tagged.first().is_some_and(|op| op.operator == "q") {
                    restored.push(tagged[0].clone());
                    if let Some(mask) = &colors.soft_mask {
                        if !matches!(mask.operands.as_slice(), [Object::Name(name)] if soft_masks.contains(name))
                        {
                            return Err(color_error("原页面的透明蒙版资源无法保留。"));
                        }
                        restored.push(mask.clone());
                    }
                    if !tagged.iter().any(|op| {
                        matches!(op.operator.as_str(), "g" | "rg" | "k" | "cs" | "sc" | "scn")
                    }) {
                        restored.extend(colors.fill.iter().cloned());
                    }
                    if !tagged.iter().any(|op| {
                        matches!(op.operator.as_str(), "G" | "RG" | "K" | "CS" | "SC" | "SCN")
                    }) {
                        restored.extend(colors.stroke.iter().cloned());
                    }
                    if colors.character_spacing != 0.0 {
                        let show_count = tagged
                            .iter()
                            .filter(|op| is_text_show(&op.operator))
                            .count();
                        if show_count != 1 {
                            return Err(color_error("无法定位要保留字距的原文字。"));
                        }
                        for operation in &tagged[1..] {
                            if is_text_show(&operation.operator) {
                                restored.push(Operation::new(
                                    "Tc",
                                    vec![Object::Real(colors.character_spacing)],
                                ));
                            }
                            restored.push(operation.clone());
                        }
                    } else {
                        restored.extend_from_slice(&tagged[1..]);
                    }
                } else {
                    restored.extend_from_slice(tagged);
                }
                current = end + 1;
            }
            streams.push(add_stream(&mut document, restored)?);
        }
        replace_streams(&mut document, page, streams)?;
        save(&mut document)
    }
}

impl<'a> PdfEngine<'a> {
    pub(super) fn prepare_content_colors(
        &self,
        document: PdfDocument<'a>,
    ) -> Result<(PdfDocument<'a>, Option<ContentColors>), String> {
        let bytes = self.document_bytes(&document, MAX_FILE_BYTES as usize)?;
        if let Some((tagged, colors)) = ContentColors::prepare(&bytes)? {
            drop(document);
            let tagged = self
                .pdfium
                .load_pdf_from_byte_vec(tagged, None)
                .map_err(pdf_error)?;
            Ok((tagged, Some(colors)))
        } else {
            Ok((document, None))
        }
    }

    pub(super) fn restore_content_colors(
        &self,
        document: PdfDocument<'a>,
        colors: ContentColors,
    ) -> Result<PdfDocument<'a>, String> {
        let bytes = self.document_bytes(&document, MAX_FILE_BYTES as usize)?;
        drop(document);
        self.pdfium
            .load_pdf_from_byte_vec(colors.restore(&bytes)?, None)
            .map_err(pdf_error)
    }
}
