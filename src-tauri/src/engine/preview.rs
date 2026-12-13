// SPDX-License-Identifier: MIT OR Apache-2.0
use super::*;

fn encoded(image: DynamicImage) -> Result<(RenderedPage, usize), String> {
    let (width, height) = (image.width(), image.height());
    let mut png = Cursor::new(Vec::new());
    image
        .write_to(&mut png, ImageFormat::Png)
        .map_err(pdf_error)?;
    let bytes = png.into_inner();
    if bytes.len() > MAX_PNG_BYTES {
        return Err("生成预览图层超过大小限制。".into());
    }
    let length = bytes.len();
    Ok((
        RenderedPage {
            width,
            height,
            data_url: format!(
                "data:image/png;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(bytes)
            ),
        },
        length,
    ))
}

fn clear_content(page: &mut PdfPage<'_>) -> Result<(), String> {
    for index in (0..page.objects().len()).rev() {
        drop(
            page.objects_mut()
                .remove_object_at_index(index as usize)
                .map_err(pdf_error)?,
        );
    }
    page.regenerate_content().map_err(pdf_error)
}

impl<'a> PdfEngine<'a> {
    /// Cache once per selected source object. Pointer moves compose these
    /// layers in the browser; they do not call PDFium or alter source objects.
    pub fn render_object_layers(
        &self,
        reference: &PageRef,
        object_index: u32,
        fingerprint: &str,
        target_width: u32,
    ) -> Result<ObjectPreviewLayers, String> {
        let inspection = self.inspect_page_content(reference)?;
        if !inspection.objects.iter().any(|o| {
            o.object_index == object_index
                && o.fingerprint == fingerprint
                && o.editable
                && !o.deleted
        }) {
            return Err("来源对象已变化或不支持实时编辑。".into());
        }
        let pivot = object_index as usize
            - reference
                .content_edits
                .iter()
                .filter(|edit| edit.object_index < object_index && edit.deleted == Some(true))
                .count();
        let mut content = reference.clone();
        content.overlays.clear();
        content.decorations.clear();
        // Isolate the three paint groups on one temporary page. Rebuilding it
        // for each group would also reapply every native text/image edit.
        let mut document = self.prepare_document(&[content])?;
        let mut page = document.pages().get(0).map_err(pdf_error)?;
        page.set_content_regeneration_strategy(PdfPageContentRegenerationStrategy::Manual);
        let size = render_dimensions(page.width().value, page.height().value, target_width, false)?;
        let render = |page: &PdfPage<'_>, clear| {
            let bitmap = page
                .render_with_config(
                    &PdfRenderConfig::new()
                        .set_target_size(size.0 as i32, size.1 as i32)
                        .render_form_data(false)
                        .render_annotations(false)
                        .set_clear_color(clear),
                )
                .map_err(pdf_error)?
                .as_image()
                .map_err(pdf_error)?;
            encoded(bitmap)
        };
        // Only toggle active objects. Regenerating streams between passes
        // would change shared graphics state and could shift object indices.
        let mut selected = page.objects().get(pivot).map_err(pdf_error)?;
        if !selected.is_active().map_err(pdf_error)? {
            return Err("所选对象不可见，无法实时预览。".into());
        }
        selected.set_inactive().map_err(pdf_error)?;
        let mut above = Vec::new();
        for index in pivot + 1..page.objects().len() as usize {
            let mut object = page.objects().get(index).map_err(pdf_error)?;
            if object.is_active().map_err(pdf_error)? {
                object.set_inactive().map_err(pdf_error)?;
                above.push(index);
            }
        }
        let (lower, lower_bytes) = render(&page, PdfColor::WHITE)?;
        for index in 0..pivot {
            page.objects()
                .get(index)
                .map_err(pdf_error)?
                .set_inactive()
                .map_err(pdf_error)?;
        }
        selected.set_active().map_err(pdf_error)?;
        let (moving, moving_bytes) = render(&page, PdfColor::new(0, 0, 0, 0))?;
        selected.set_inactive().map_err(pdf_error)?;
        drop(selected);
        for index in above {
            page.objects()
                .get(index)
                .map_err(pdf_error)?
                .set_active()
                .map_err(pdf_error)?;
        }
        let (upper, upper_bytes) = render(&page, PdfColor::new(0, 0, 0, 0))?;
        let foreground = self.render_foreground(
            &mut document,
            &mut page,
            reference,
            size,
            lower_bytes + moving_bytes + upper_bytes,
        )?;
        Ok(ObjectPreviewLayers {
            lower,
            moving,
            upper,
            foreground,
        })
    }
    /// Stable PDF background + transparent foreground. Added images are composed
    /// in the reader, between the PDF content and its decorations/annotations.
    /// The original document and the export/print renderer are never modified.
    pub fn render_page_layers(
        &self,
        reference: &PageRef,
        target_width: u32,
    ) -> Result<RenderedPageLayers, String> {
        if !reference.overlays.is_empty() {
            return Err("分层底图请求不能包含新增图像。".into());
        }
        let mut base = reference.clone();
        base.decorations.clear();
        let mut document = self.prepare_document(&[base])?;
        let mut page = document.pages().get(0).map_err(pdf_error)?;
        let (width, height) =
            render_dimensions(page.width().value, page.height().value, target_width, false)?;
        let background = page
            .render_with_config(
                &PdfRenderConfig::new()
                    .set_target_size(width as i32, height as i32)
                    .render_form_data(false)
                    .render_annotations(false),
            )
            .map_err(pdf_error)?
            .as_image()
            .map_err(pdf_error)?;
        let (background, background_bytes) = encoded(background)?;
        let foreground = self.render_foreground(
            &mut document,
            &mut page,
            reference,
            (width, height),
            background_bytes,
        )?;
        Ok(RenderedPageLayers {
            background,
            foreground,
        })
    }

    /// Last pass on a disposable page. Both the reader and object drag
    /// preview need these same layers, without rendering a second background.
    fn render_foreground(
        &self,
        document: &mut PdfDocument<'a>,
        page: &mut PdfPage<'a>,
        reference: &PageRef,
        (width, height): (u32, u32),
        mut total_bytes: usize,
    ) -> Result<Vec<RenderedPreviewLayer>, String> {
        let config = || {
            PdfRenderConfig::new()
                .set_target_size(width as i32, height as i32)
                .render_form_data(false)
        };
        let mut foreground = Vec::new();
        let annotations: Vec<_> = page
            .annotations()
            .iter()
            .map(|annotation| {
                (
                    annotation.annotation_type() == PdfPageAnnotationType::Highlight,
                    annotation.is_hidden(),
                )
            })
            .collect();
        if !reference.decorations.is_empty() || !annotations.is_empty() {
            page.set_content_regeneration_strategy(PdfPageContentRegenerationStrategy::Manual);
            clear_content(page)?;
            if !reference.decorations.is_empty() {
                self.append_decorations(
                    document,
                    page,
                    reference,
                    &mut content::ContentFontCache::default(),
                )?;
                let bitmap = page
                    .render_with_config(
                        &config()
                            .render_annotations(false)
                            .set_clear_color(PdfColor::new(0, 0, 0, 0)),
                    )
                    .map_err(pdf_error)?
                    .as_image()
                    .map_err(pdf_error)?;
                let (image, bytes) = encoded(bitmap)?;
                total_bytes += bytes;
                foreground.push(RenderedPreviewLayer {
                    image,
                    blend_mode: OverlayBlendMode::Normal,
                });
                clear_content(page)?;
            }
            // Standard highlight appearances use Multiply. A transparent PNG
            // cannot retain that operator by itself: render highlight and normal
            // annotation groups separately, then carry their compositing modes.
            for multiply in [true, false] {
                if !annotations
                    .iter()
                    .any(|(kind, hidden)| *kind == multiply && !hidden)
                {
                    continue;
                }
                for (index, (kind, hidden)) in annotations.iter().enumerate() {
                    page.annotations()
                        .get(index)
                        .map_err(pdf_error)?
                        .set_is_hidden(*hidden || *kind != multiply)
                        .map_err(pdf_error)?;
                }
                let bitmap = page
                    .render_with_config(
                        &config()
                            .render_annotations(true)
                            .set_clear_color(PdfColor::new(0, 0, 0, 0)),
                    )
                    .map_err(pdf_error)?
                    .as_image()
                    .map_err(pdf_error)?;
                let (image, bytes) = encoded(bitmap)?;
                total_bytes += bytes;
                foreground.push(RenderedPreviewLayer {
                    image,
                    blend_mode: if multiply {
                        OverlayBlendMode::Multiply
                    } else {
                        OverlayBlendMode::Normal
                    },
                });
            }
        }
        if total_bytes > MAX_PNG_BYTES {
            return Err("合计预览图层超过大小限制，请降低缩放比例。".into());
        }

        Ok(foreground)
    }
}
