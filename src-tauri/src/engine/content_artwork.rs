// SPDX-License-Identifier: MIT OR Apache-2.0
use lopdf::content::{Content, Operation};
use lopdf::{Dictionary, Document, Object, ObjectId, Stream};
use std::collections::HashSet;

#[derive(Clone, Copy)]
struct Transform([f64; 6]);

impl Transform {
    const IDENTITY: Self = Self([1.0, 0.0, 0.0, 1.0, 0.0, 0.0]);

    fn concatenate(self, operands: &[Object]) -> Result<Self, String> {
        let [a, b, c, d, e, f] = self.0;
        let [g, h, i, j, k, l] = numbers(operands)?;
        Ok(Self([
            a * g + c * h,
            b * g + d * h,
            a * i + c * j,
            b * i + d * j,
            a * k + c * l + e,
            b * k + d * l + f,
        ]))
    }

    fn enclosing_box(self, page_box: [f64; 4]) -> Result<Vec<Object>, String> {
        let [a, b, c, d, e, f] = self.0;
        let determinant = a * d - b * c;
        let [x0, y0, x1, y1] = page_box;
        let mut bounds = [
            f64::INFINITY,
            f64::INFINITY,
            f64::NEG_INFINITY,
            f64::NEG_INFINITY,
        ];
        for (x, y) in [(x0, y0), (x0, y1), (x1, y0), (x1, y1)] {
            let local_x = (d * (x - e) - c * (y - f)) / determinant;
            let local_y = (a * (y - f) - b * (x - e)) / determinant;
            if !local_x.is_finite() || !local_y.is_finite() {
                return Err("无法保留非可逆变换中的渐变背景。".into());
            }
            bounds[0] = bounds[0].min(local_x);
            bounds[1] = bounds[1].min(local_y);
            bounds[2] = bounds[2].max(local_x);
            bounds[3] = bounds[3].max(local_y);
        }
        [
            bounds[0] - 1.0,
            bounds[1] - 1.0,
            bounds[2] + 1.0,
            bounds[3] + 1.0,
        ]
        .into_iter()
        .map(|value| {
            let value = value as f32;
            value
                .is_finite()
                .then_some(Object::Real(value))
                .ok_or_else(|| "渐变背景超出可保留的坐标范围。".to_string())
        })
        .collect()
    }
}

fn numbers<const COUNT: usize>(objects: &[Object]) -> Result<[f64; COUNT], String> {
    let objects: &[Object; COUNT] = objects.try_into().map_err(|_| "渐变背景的坐标参数无效。")?;
    let mut values = [0.0; COUNT];
    for (value, object) in values.iter_mut().zip(objects) {
        *value = match object {
            Object::Integer(value) => *value as f64,
            Object::Real(value) if value.is_finite() => f64::from(*value),
            _ => return Err("渐变背景的坐标参数无效。".into()),
        };
    }
    Ok(values)
}

pub(super) fn inherited<'a>(
    document: &'a Document,
    mut page: ObjectId,
    key: &[u8],
) -> Result<Option<&'a Object>, String> {
    let mut seen = HashSet::new();
    while seen.insert(page) && seen.len() <= 128 {
        let dictionary = document
            .get_dictionary(page)
            .map_err(|error| error.to_string())?;
        if let Ok(value) = dictionary.get_deref(key, document) {
            return Ok(Some(value));
        }
        match dictionary.get(b"Parent").and_then(Object::as_reference) {
            Ok(parent) => page = parent,
            Err(_) => return Ok(None),
        }
    }
    Err("页面资源继承结构无效。".into())
}

fn expand_inline_color_space(color: &mut Object) {
    match color {
        Object::Name(name) => {
            let name_full: &[u8] = match name.as_slice() {
                b"G" | b"Gray" => b"DeviceGray",
                b"RGB" => b"DeviceRGB",
                b"CMYK" => b"DeviceCMYK",
                _ => return,
            };
            *name = name_full.to_vec();
        }
        Object::Array(items) => {
            if let [Object::Name(kind), base, ..] = items.as_mut_slice() {
                if matches!(kind.as_slice(), b"I" | b"Indexed") {
                    *kind = b"Indexed".to_vec();
                    expand_inline_color_space(base);
                }
            }
        }
        _ => {}
    }
}

fn inline_image(operation: &Operation) -> Result<Stream, String> {
    let [Object::Stream(image)] = operation.operands.as_slice() else {
        return Err("无法安全保留本页的内联图像。".into());
    };
    let mut image = image.clone();
    for (short, full) in [
        (b"BPC".as_slice(), "BitsPerComponent"),
        (b"CS", "ColorSpace"),
        (b"D", "Decode"),
        (b"DP", "DecodeParms"),
        (b"F", "Filter"),
        (b"H", "Height"),
        (b"IM", "ImageMask"),
        (b"I", "Interpolate"),
        (b"W", "Width"),
    ] {
        if let Some(value) = image.dict.remove(short) {
            image.dict.set(full, value);
        }
    }
    if let Ok(color) = image.dict.get_mut(b"ColorSpace") {
        expand_inline_color_space(color);
    }
    image.dict.set("Type", Object::Name(b"XObject".to_vec()));
    image.dict.set("Subtype", Object::Name(b"Image".to_vec()));
    Ok(image)
}

/// PDFium's native editor cannot regenerate these paint operators. Wrap each
/// one as a resource-backed object at the same paint position. The outer
/// graphics state, clipping path and drawing order still belong to the page.
pub(super) fn preserve_artwork(
    document: &mut Document,
    page: ObjectId,
    contents: &mut [Content<Vec<Operation>>],
) -> Result<bool, String> {
    let operators = || contents.iter().flat_map(|stream| stream.operations.iter());
    let has_shading = operators().any(|op| op.operator == "sh");
    if !has_shading && !operators().any(|op| op.operator == "BI") {
        return Ok(false);
    }
    let mut resources = inherited(document, page, b"Resources")?
        .and_then(|value| value.as_dict().ok())
        .cloned()
        .unwrap_or_default();
    let mut xobjects = resources
        .get_deref(b"XObject", document)
        .and_then(Object::as_dict)
        .cloned()
        .unwrap_or_default();
    let shade_resources = has_shading.then(|| document.add_object(resources.clone()));
    let page_box = if has_shading {
        let value =
            inherited(document, page, b"MediaBox")?.ok_or("页面缺少渐变保留所需的纸面尺寸。")?;
        numbers(value.as_array().map_err(|error| error.to_string())?)?
    } else {
        [0.0; 4]
    };
    let mut transform = Transform::IDENTITY;
    let mut saved = Vec::new();
    let mut counter = 0usize;
    for operation in contents
        .iter_mut()
        .flat_map(|stream| stream.operations.iter_mut())
    {
        let artwork = match operation.operator.as_str() {
            "q" if has_shading => {
                saved.push(transform);
                continue;
            }
            "Q" if has_shading => {
                transform = saved.pop().unwrap_or(Transform::IDENTITY);
                continue;
            }
            "cm" if has_shading => {
                transform = transform.concatenate(&operation.operands)?;
                continue;
            }
            "BI" => inline_image(operation)?,
            "sh" => {
                let mut dictionary = Dictionary::new();
                dictionary.set("Type", Object::Name(b"XObject".to_vec()));
                dictionary.set("Subtype", Object::Name(b"Form".to_vec()));
                dictionary.set("BBox", transform.enclosing_box(page_box)?);
                dictionary.set(
                    "Resources",
                    shade_resources.ok_or("渐变缺少原始页面资源。")?,
                );
                let bytes = Content {
                    operations: vec![operation.clone()],
                }
                .encode()
                .map_err(|error| error.to_string())?;
                Stream::new(dictionary, bytes)
            }
            _ => continue,
        };
        let name = loop {
            let name = format!("JerrivellArtwork{counter}").into_bytes();
            counter += 1;
            if !xobjects.has(&name) {
                break name;
            }
        };
        xobjects.set(name.clone(), document.add_object(artwork));
        *operation = Operation::new("Do", vec![Object::Name(name)]);
    }
    resources.set("XObject", xobjects);
    document
        .get_dictionary_mut(page)
        .map_err(|error| error.to_string())?
        .set("Resources", resources);
    Ok(true)
}
