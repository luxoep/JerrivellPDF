use super::*;
use image::{ImageDecoder, ImageReader, Limits};

const MAX_ASSET_INPUT_BYTES: u64 = 24 * 1024 * 1024;
const MAX_ASSET_PIXELS: u64 = 16 * 1024 * 1024;
const MAX_DECODE_SIDE: u32 = 8192;
const MAX_ASSET_SIDE: u32 = 2400;
const MAX_ASSET_COUNT: usize = 64;
const MAX_ASSET_MEMORY: usize = 64 * 1024 * 1024;
const MAX_REGISTER_DATA_URL: usize = 1_500_000;
const MAX_OVERLAYS_PER_PAGE: usize = 64;
const PDF_STAMP_RENDER_SIDE: u32 = 1600;

pub(super) struct ImageAsset {
    pub(super) png: Vec<u8>,
    pub(super) width: u32,
    pub(super) height: u32,
    pub(super) source_paths: Vec<PathBuf>,
}

fn invalid(message: impl std::fmt::Display) -> String {
    format!("ASSET_INVALID: {message}")
}

pub(super) fn check_image_dimensions(width: u32, height: u32) -> Result<(), String> {
    if width == 0
        || height == 0
        || width > MAX_DECODE_SIDE
        || height > MAX_DECODE_SIDE
        || u64::from(width) * u64::from(height) > MAX_ASSET_PIXELS
    {
        return Err(invalid(
            "图片尺寸超过限制；最多 1600 万像素，单边最多 8192 像素。",
        ));
    }
    Ok(())
}

pub(super) fn decode_image(bytes: &[u8], expected_png: bool) -> Result<DynamicImage, String> {
    let format =
        image::guess_format(bytes).map_err(|_| invalid("图片格式无效，请选择 PNG 或 JPEG。"))?;
    if !matches!(format, ImageFormat::Png | ImageFormat::Jpeg)
        || (expected_png && format != ImageFormat::Png)
    {
        return Err(invalid("只支持 PNG 或 JPEG；登记的绘制图层必须为 PNG。"));
    }
    let (width, height) = ImageReader::with_format(Cursor::new(bytes), format)
        .into_dimensions()
        .map_err(|e| invalid(format!("无法读取图片尺寸：{e}")))?;
    check_image_dimensions(width, height)?;
    let mut reader = ImageReader::with_format(Cursor::new(bytes), format);
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_DECODE_SIDE);
    limits.max_image_height = Some(MAX_DECODE_SIDE);
    limits.max_alloc = Some(128 * 1024 * 1024);
    reader.limits(limits);
    let mut decoder = reader
        .into_decoder()
        .map_err(|e| invalid(format!("无法解码图片：{e}")))?;
    let orientation = decoder
        .orientation()
        .unwrap_or(image::metadata::Orientation::NoTransforms);
    let mut image =
        DynamicImage::from_decoder(decoder).map_err(|e| invalid(format!("无法解码图片：{e}")))?;
    image.apply_orientation(orientation);
    Ok(image)
}

pub(super) fn normalized_image(bytes: &[u8], expected_png: bool) -> Result<DynamicImage, String> {
    let image = decode_image(bytes, expected_png)?;
    let image = if image.width() > MAX_ASSET_SIDE || image.height() > MAX_ASSET_SIDE {
        image.resize(
            MAX_ASSET_SIDE,
            MAX_ASSET_SIDE,
            image::imageops::FilterType::Lanczos3,
        )
    } else {
        image
    };
    Ok(DynamicImage::ImageRgba8(image.to_rgba8()))
}

fn encode_png(image: &DynamicImage) -> Result<Vec<u8>, String> {
    let mut encoded = Cursor::new(Vec::new());
    image
        .write_to(&mut encoded, ImageFormat::Png)
        .map_err(|e| invalid(format!("无法生成 PNG：{e}")))?;
    Ok(encoded.into_inner())
}

fn fragment_pixels(
    mut pixels: image::RgbaImage,
    crop: &PdfStampCrop,
    remove_white: bool,
    trim: bool,
) -> image::RgbaImage {
    let (width, height) = pixels.dimensions();
    if !crop.points.is_empty() || !crop.regions.is_empty() {
        super::image_edit::crop_mask(&mut pixels, crop);
    }
    let left = ((crop.x * width as f32).floor() as u32).min(width - 1);
    let top = ((crop.y * height as f32).floor() as u32).min(height - 1);
    let right = (((crop.x + crop.width) * width as f32).ceil() as u32)
        .min(width)
        .max(left + 1);
    let bottom = (((crop.y + crop.height) * height as f32).ceil() as u32)
        .min(height)
        .max(top + 1);
    pixels = image::imageops::crop_imm(&pixels, left, top, right - left, bottom - top).to_image();
    if remove_white {
        for pixel in pixels.pixels_mut() {
            if pixel.0[0] >= 245 && pixel.0[1] >= 245 && pixel.0[2] >= 245 {
                pixel.0 = [0, 0, 0, 0];
            }
        }
    }
    if trim {
        let mut bounds: Option<(u32, u32, u32, u32)> = None;
        for (x, y, pixel) in pixels.enumerate_pixels() {
            if pixel.0[3] != 0 {
                bounds = Some(match bounds {
                    Some((l, t, r, b)) => (l.min(x), t.min(y), r.max(x), b.max(y)),
                    None => (x, y, x, y),
                });
            }
        }
        pixels = match bounds {
            Some((l, t, r, b)) => {
                image::imageops::crop_imm(&pixels, l, t, r - l + 1, b - t + 1).to_image()
            }
            None => image::RgbaImage::new(1, 1),
        };
    }
    pixels
}

#[cfg(test)]
mod fragment_tests {
    use super::*;
    fn region(x: f32, width: f32) -> PdfStampCrop {
        PdfStampCrop {
            x,
            y: 0.0,
            width,
            height: 1.0,
            points: vec![],
            regions: vec![],
        }
    }
    #[test]
    fn separate_regions_retain_their_own_pixels_without_mutating_source() {
        let mut source = image::RgbaImage::from_pixel(100, 80, image::Rgba([255, 255, 255, 255]));
        source.put_pixel(10, 20, image::Rgba([180, 40, 20, 255]));
        source.put_pixel(60, 30, image::Rgba([30, 90, 190, 255]));
        let first = fragment_pixels(source.clone(), &region(0.0, 0.5), false, false);
        let second = fragment_pixels(source.clone(), &region(0.5, 0.5), false, false);
        assert_eq!(first.dimensions(), (50, 80));
        assert_eq!(second.dimensions(), (50, 80));
        assert_eq!(first.get_pixel(10, 20).0, [180, 40, 20, 255]);
        assert_eq!(second.get_pixel(10, 30).0, [30, 90, 190, 255]);
        assert_eq!(source.dimensions(), (100, 80));
        assert_eq!(source.get_pixel(60, 30).0, [30, 90, 190, 255]);
    }
    #[test]
    fn freeform_fragment_has_transparent_outside_and_opt_in_white_key() {
        let mut crop = region(0.0, 1.0);
        crop.points = vec![
            ImagePoint { x: 0.0, y: 0.0 },
            ImagePoint { x: 1.0, y: 0.0 },
            ImagePoint { x: 0.0, y: 1.0 },
        ];
        let source = image::RgbaImage::from_pixel(100, 100, image::Rgba([255, 255, 255, 255]));
        let kept = fragment_pixels(source.clone(), &crop, false, false);
        assert_eq!(kept.get_pixel(10, 10).0, [255, 255, 255, 255]);
        assert_eq!(kept.get_pixel(90, 90).0[3], 0);
        let keyed = fragment_pixels(source, &crop, true, true);
        assert_eq!(keyed.dimensions(), (1, 1));
        assert_eq!(keyed.get_pixel(0, 0).0[3], 0);
    }
    #[test]
    fn transparent_trim_retains_a_pale_colored_pixel() {
        let mut source = image::RgbaImage::new(100, 80);
        source.put_pixel(70, 30, image::Rgba([250, 230, 240, 170]));
        let trimmed = fragment_pixels(source, &region(0.0, 1.0), true, true);
        assert_eq!(trimmed.dimensions(), (1, 1));
        assert_eq!(trimmed.get_pixel(0, 0).0, [250, 230, 240, 170]);
    }
}

impl ImageAsset {
    fn memory_size(&self) -> usize {
        self.png.len()
    }
    pub(super) fn decoded_size(&self) -> u64 {
        self.width as u64 * self.height as u64 * 4
    }
    fn info(&self, id: &str) -> ImageAssetInfo {
        ImageAssetInfo {
            id: id.into(),
            data_url: format!(
                "data:image/png;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(&self.png)
            ),
            width: self.width,
            height: self.height,
        }
    }
}

impl<'a> PdfEngine<'a> {
    pub fn get_image_asset(&self, id: &str) -> Result<ImageAssetInfo, String> {
        self.assets
            .get(id)
            .map(|asset| asset.info(id))
            .ok_or_else(|| invalid("图像资源已失效，请重新选择。"))
    }

    pub fn rasterize_page_asset(&mut self, reference: &PageRef) -> Result<ImageAssetInfo, String> {
        let document = self.prepare_document(&[reference.clone()])?;
        let page = document.pages().get(0).map_err(pdf_error)?;
        let scale = 2400.0 / page.width().value.max(page.height().value);
        let (width, height) = (
            (page.width().value * scale).round().max(1.0) as i32,
            (page.height().value * scale).round().max(1.0) as i32,
        );
        let image = page
            .render_with_config(
                &PdfRenderConfig::new()
                    .set_target_size(width, height)
                    .render_form_data(false)
                    .render_annotations(true),
            )
            .map_err(pdf_error)?
            .as_image()
            .map_err(pdf_error)?;
        drop(page);
        drop(document);
        self.store_image(image, None)
    }
    pub(super) fn store_image(
        &mut self,
        image: DynamicImage,
        source_path: Option<PathBuf>,
    ) -> Result<ImageAssetInfo, String> {
        let png = encode_png(&image)?;
        if let Some((id, asset)) = self.assets.iter_mut().find(|(_, asset)| asset.png == png) {
            // Remember an imported source even when a generated identical image was registered first.
            if let Some(path) = source_path {
                if !asset.source_paths.contains(&path) {
                    asset.source_paths.push(path);
                }
            }
            return Ok(asset.info(id));
        }
        if self.assets.len() >= MAX_ASSET_COUNT {
            return Err(invalid(
                "当前最多登记 64 个不同图片，请先保存并重新打开工作区。",
            ));
        }
        let asset = ImageAsset {
            width: image.width(),
            height: image.height(),
            png,
            source_paths: source_path.into_iter().collect(),
        };
        let used: usize = self.assets.values().map(ImageAsset::memory_size).sum();
        if used.saturating_add(asset.memory_size()) > MAX_ASSET_MEMORY {
            return Err(invalid(
                "图片工作区超过 64 MiB，请缩小图片或先保存并重新打开工作区。",
            ));
        }
        let id = format!("asset-{}-{}", std::process::id(), self.next_asset_id);
        self.next_asset_id += 1;
        let info = asset.info(&id);
        self.assets.insert(id, asset);
        Ok(info)
    }

    pub fn register_image(&mut self, data_url: &str) -> Result<ImageAssetInfo, String> {
        if data_url.len() > MAX_REGISTER_DATA_URL {
            return Err(invalid(
                "绘制图层过大，请缩小图像；PNG 数据地址最多 150 万字节。",
            ));
        }
        let encoded = data_url
            .strip_prefix("data:image/png;base64,")
            .ok_or_else(|| invalid("只接受本地 PNG 数据地址，不接受远程地址或 SVG。"))?;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .map_err(|_| invalid("PNG 数据编码无效。"))?;
        let image = normalized_image(&bytes, true)?;
        self.store_image(image, None)
    }

    /// Crop one immutable page snapshot into separate reusable fragments. No file
    /// reread or additional PDF rendering, and no partially committed batch.
    pub fn create_image_fragments(
        &mut self,
        asset_id: &str,
        crops: &[PdfStampCrop],
        remove_white: bool,
        trim: bool,
    ) -> Result<Vec<ImageAssetInfo>, String> {
        if crops.is_empty() || crops.len() > 16 {
            return Err(invalid("一次须生成 1～16 个片段。"));
        }
        for crop in crops {
            super::image_edit::validate_crop(crop)?;
        }
        let source = self
            .assets
            .get(asset_id)
            .ok_or_else(|| invalid("来源页面快照已失效，请重新载入来源页。"))?;
        let pixels = normalized_image(&source.png, true)?.into_rgba8();
        let source_paths = source.source_paths.clone();
        let before: std::collections::HashSet<_> = self.assets.keys().cloned().collect();
        let starting_id = self.next_asset_id;
        let result = (|| {
            let mut output = Vec::with_capacity(crops.len());
            let mut decoded = 0_u64;
            for crop in crops {
                let image = fragment_pixels(pixels.clone(), crop, remove_white, trim);
                decoded += image.width() as u64 * image.height() as u64 * 4;
                if decoded > 64 * 1024 * 1024 {
                    return Err(invalid("本批片段解码量超过 64 MiB，请分批生成或缩小选区。"));
                }
                let info = self.store_image(DynamicImage::ImageRgba8(image), None)?;
                if info.data_url.len() > MAX_REGISTER_DATA_URL {
                    return Err(invalid(
                        "片段 PNG 超过 150 万字节，请缩小选区或拆为更小片段。",
                    ));
                }
                output.push(info);
            }
            Ok(output)
        })();
        match result {
            Ok(output) => {
                for info in &output {
                    let asset = self.assets.get_mut(&info.id).unwrap();
                    for path in &source_paths {
                        if !asset.source_paths.contains(path) {
                            asset.source_paths.push(path.clone());
                        }
                    }
                }
                Ok(output)
            }
            Err(error) => {
                self.assets.retain(|id, _| before.contains(id));
                self.next_asset_id = starting_id;
                Err(error)
            }
        }
    }

    fn read_local_image(path: &str) -> Result<(DynamicImage, PathBuf), String> {
        let path = Path::new(path)
            .canonicalize()
            .map_err(|e| invalid(format!("无法打开图片：{e}")))?;
        let file = File::open(&path).map_err(|e| invalid(format!("无法读取图片：{e}")))?;
        let metadata = file.metadata().map_err(|e| invalid(e))?;
        if !metadata.is_file() || metadata.len() == 0 || metadata.len() > MAX_ASSET_INPUT_BYTES {
            return Err(invalid("请选择非空 PNG/JPEG 文件，单个文件最多 24 MiB。"));
        }
        let mut bytes = Vec::with_capacity(metadata.len() as usize);
        file.take(MAX_ASSET_INPUT_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| invalid(e))?;
        if bytes.len() as u64 > MAX_ASSET_INPUT_BYTES {
            return Err(invalid("图片读取期间超过 24 MiB 限制。"));
        }
        let image = normalized_image(&bytes, false)?;
        Ok((image, path))
    }

    pub fn import_image(&mut self, path: &str) -> Result<ImageAssetInfo, String> {
        let (image, path) = Self::read_local_image(path)?;
        self.store_image(image, Some(path))
    }
    pub fn preview_image(&self, path: &str) -> Result<Value, String> {
        let (image, _) = Self::read_local_image(path)?;
        let (width, height) = (image.width(), image.height());
        let thumbnail = image.thumbnail(600, 600);
        Ok(
            json!({"dataUrl":format!("data:image/png;base64,{}",base64::engine::general_purpose::STANDARD.encode(encode_png(&thumbnail)?)),"width":width,"height":height,"thumbnailWidth":thumbnail.width(),"thumbnailHeight":thumbnail.height()}),
        )
    }

    /// Rasterize only the requested page into a reusable, local image asset.
    /// The temporary document is not added to the workspace source registry.
    pub fn import_pdf_stamp(
        &mut self,
        path: &str,
        page_index: u32,
        remove_white_background: bool,
        trim_transparent_margins: bool,
        crop: Option<&PdfStampCrop>,
    ) -> Result<PdfStampInfo, String> {
        if let Some(rect) = crop {
            super::image_edit::validate_crop(rect)?;
        }
        if let Some(rect) = crop {
            if [rect.x, rect.y, rect.width, rect.height]
                .iter()
                .any(|v| !v.is_finite())
                || rect.x < 0.0
                || rect.y < 0.0
                || rect.width <= 0.0
                || rect.height <= 0.0
                || rect.x + rect.width > 1.000001
                || rect.y + rect.height > 1.000001
            {
                return Err(invalid("PDF 片段选区无效，选区必须位于页面范围内。"));
            }
        }
        let path = Path::new(path)
            .canonicalize()
            .map_err(|e| invalid(format!("无法打开 PDF 图章：{e}")))?;
        let file = File::open(&path).map_err(|e| invalid(format!("无法读取 PDF 图章：{e}")))?;
        let metadata = file.metadata().map_err(|e| invalid(e))?;
        if !metadata.is_file() || metadata.len() == 0 || metadata.len() > MAX_FILE_BYTES {
            return Err(invalid("请选择非空 PDF 图章文件，单个文件最多 256 MiB。"));
        }
        let mut bytes = Vec::with_capacity(metadata.len() as usize);
        file.take(MAX_FILE_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| invalid(e))?;
        if bytes.len() as u64 > MAX_FILE_BYTES {
            return Err(invalid("PDF 图章读取期间超过 256 MiB 限制。"));
        }
        let document = self
            .pdfium
            .load_pdf_from_byte_vec(bytes, None)
            .map_err(|e| match e {
                PdfiumError::PdfiumLibraryInternalError(PdfiumInternalError::PasswordError) => {
                    invalid(
                        "PASSWORD_REQUIRED: 此 PDF 图章需要密码；请先提供可直接打开的授权副本。",
                    )
                }
                other => invalid(format!(
                    "无法打开 PDF 图章，文件可能损坏或格式不受支持：{other}"
                )),
            })?;
        let page_count = document.pages().len() as u32;
        if page_count == 0 || page_count as usize > MAX_PAGES {
            return Err(invalid("PDF 图章文件必须包含 1～5000 页。"));
        }
        if page_index >= page_count {
            return Err(invalid(format!(
                "PDF 图章页码超出范围，该文件共有 {page_count} 页。"
            )));
        }
        let image = {
            let page = document.pages().get(page_index as i32).map_err(pdf_error)?;
            let (width, height) = (page.width().value, page.height().value);
            valid_page_size(width, height)?;
            let scale = PDF_STAMP_RENDER_SIDE as f64 / (width as f64).max(height as f64);
            let width = (width as f64 * scale).round().max(1.0) as u32;
            let height = (height as f64 * scale).round().max(1.0) as u32;
            if width > MAX_RENDER_SIDE
                || height > MAX_RENDER_SIDE
                || u64::from(width) * u64::from(height) > MAX_RENDER_PIXELS
            {
                return Err(invalid("PDF 图章渲染超过像素限制。"));
            }
            let config = PdfRenderConfig::new()
                .set_target_size(width as i32, height as i32)
                .set_clear_color(PdfColor::new(0, 0, 0, 0))
                .render_form_data(false)
                .render_annotations(true);
            let pixels = page
                .render_with_config(&config)
                .map_err(pdf_error)?
                .as_image()
                .map_err(pdf_error)?
                .into_rgba8();
            let whole = PdfStampCrop {
                x: 0.0,
                y: 0.0,
                width: 1.0,
                height: 1.0,
                points: vec![],
                regions: vec![],
            };
            DynamicImage::ImageRgba8(fragment_pixels(
                pixels,
                crop.unwrap_or(&whole),
                remove_white_background,
                trim_transparent_margins,
            ))
        };
        drop(document);
        let image = self.store_image(image, Some(path))?;
        Ok(PdfStampInfo { image, page_count })
    }

    pub fn export_image(&self, asset_id: &str, output_path: &str) -> Result<ExportedPage, String> {
        let asset = self
            .assets
            .get(asset_id)
            .ok_or_else(|| invalid("图片资源已失效，请重新导入或制作。"))?;
        let destination = self.destination(output_path, "png")?;
        let mut temporary =
            NamedTempFile::new_in(destination.parent().unwrap()).map_err(pdf_error)?;
        temporary.write_all(&asset.png).map_err(pdf_error)?;
        temporary.as_file_mut().sync_all().map_err(pdf_error)?;
        self.destination(output_path, "png")?;
        temporary
            .persist(&destination)
            .map_err(|e| format!("无法提交图片导出结果：{}", e.error))?;
        Ok(ExportedPage {
            path: destination.to_string_lossy().into_owned(),
        })
    }

    pub(super) fn protect_asset_source(&self, output: &Path) -> Result<(), String> {
        for asset in self.assets.values() {
            for source in &asset.source_paths {
                if source
                    .to_string_lossy()
                    .eq_ignore_ascii_case(&output.to_string_lossy())
                    || (output.exists() && same_file::is_same_file(source, output).unwrap_or(true))
                {
                    return Err(invalid(
                        "为保护来源文件，不能覆盖已导入的图片或 PDF 图章，请使用其他文件名。",
                    ));
                }
            }
        }
        Ok(())
    }

    pub(super) fn validate_overlays(&self, overlays: &[PageOverlay]) -> Result<(), String> {
        if overlays.len() > MAX_OVERLAYS_PER_PAGE {
            return Err(invalid("每页最多放置 64 个图层。"));
        }
        let mut ids = std::collections::HashSet::new();
        let mut decoded_bytes = 0_u64;
        for item in overlays {
            if item.id.is_empty() || item.id.len() > 128 || !ids.insert(&item.id) {
                return Err(invalid("图层标识为空、重复或过长。"));
            }
            if !self.assets.contains_key(&item.asset_id) {
                return Err(invalid("图片资源已失效，请重新导入或制作。"));
            }
            decoded_bytes += self.assets[&item.asset_id].decoded_size();
            if decoded_bytes > 64 * 1024 * 1024 {
                return Err(invalid(
                    "本页图片图层的总解码量超过 64 MiB，请缩小图片或减少图层。",
                ));
            }
            if !matches!(item.rotation, 0 | 90 | 180 | 270) {
                return Err(invalid("图层方向必须为 0、90、180 或 270 度。"));
            }
            let values = [item.x, item.y, item.width, item.height, item.opacity];
            if values.iter().any(|v| !v.is_finite())
                || item.x < 0.0
                || item.y < 0.0
                || item.width <= 0.0
                || item.height <= 0.0
                || item.x + item.width > 1.000001
                || item.y + item.height > 1.000001
                || !(0.0..=1.0).contains(&item.opacity)
            {
                return Err(invalid(
                    "图层位置、尺寸或透明度无效，图层必须位于页面范围内。",
                ));
            }
        }
        Ok(())
    }

    pub(super) fn copy_prepared_page(
        &self,
        output: &mut PdfDocument<'a>,
        reference: &PageRef,
        index: i32,
    ) -> Result<(), String> {
        let mut fonts = super::content::ContentFontCache::default();
        self.copy_prepared_page_with_fonts(output, reference, index, &mut fonts)
    }

    pub(super) fn copy_prepared_page_with_fonts(
        &self,
        output: &mut PdfDocument<'a>,
        reference: &PageRef,
        index: i32,
        fonts: &mut super::content::ContentFontCache,
    ) -> Result<(), String> {
        let source = self.source(reference)?;
        let editable = if reference.content_edits.is_empty() {
            None
        } else {
            Some(self.edited_content_page(reference)?)
        };
        let (document, source_index) = editable.as_ref().map_or(
            (&source.document, reference.page_index as i32),
            |(document, _)| (document, 0),
        );
        output
            .pages_mut()
            .copy_page_from_document(document, source_index, index)
            .map_err(pdf_error)?;
        let mut page = output.pages().get(index).map_err(pdf_error)?;
        if editable.is_none() {
            let intrinsic = page.rotation().map_err(pdf_error)?.as_degrees() as u16;
            page.set_rotation(rotation(intrinsic + reference.rotation));
        } else if editable.as_ref().is_some_and(|(_, applied)| !applied) {
            self.apply_content_edits(output, &mut page, reference, fonts)?;
        }
        if reference.overlays.is_empty() {
            return self.append_decorations(output, &mut page, reference, fonts);
        }

        // DeviceToPage includes the page's native rotation and CropBox/MediaBox origin.
        // A virtual square viewport is sufficient: only its three corners are converted,
        // then normalized coordinates are interpolated continuously without pixel rounding.
        let config = PdfRenderConfig::new().set_target_size(1000, 1000);
        let (ox, oy) = page.pixels_to_points(0, 0, &config).map_err(pdf_error)?;
        let (rx, ry) = page.pixels_to_points(1000, 0, &config).map_err(pdf_error)?;
        let (bx, by) = page.pixels_to_points(0, 1000, &config).map_err(pdf_error)?;
        let axis_x = (rx.value - ox.value, ry.value - oy.value);
        let axis_y = (bx.value - ox.value, by.value - oy.value);
        for item in &reference.overlays {
            let asset = &self.assets[&item.asset_id];
            let decoded = image::load_from_memory_with_format(&asset.png, ImageFormat::Png)
                .map_err(|e| invalid(e))?;
            let mut pixels = match item.rotation {
                90 => decoded.rotate90(),
                180 => decoded.rotate180(),
                270 => decoded.rotate270(),
                _ => decoded,
            }
            .into_rgba8();
            if item.opacity < 1.0 {
                for pixel in pixels.pixels_mut() {
                    pixel.0[3] = (pixel.0[3] as f32 * item.opacity).round() as u8;
                }
            }
            let image = DynamicImage::ImageRgba8(pixels);
            let matrix = PdfMatrix::new(
                axis_x.0 * item.width,
                axis_x.1 * item.width,
                -axis_y.0 * item.height,
                -axis_y.1 * item.height,
                ox.value + axis_x.0 * item.x + axis_y.0 * (item.y + item.height),
                oy.value + axis_x.1 * item.x + axis_y.1 * (item.y + item.height),
            );
            let mut object = page
                .objects_mut()
                .create_image_object(PdfPoints::ZERO, PdfPoints::ZERO, &image, None, None)
                .map_err(pdf_error)?;
            object.reset_matrix(matrix).map_err(pdf_error)?;
            object
                .set_blend_mode(match item.blend_mode {
                    OverlayBlendMode::Normal => PdfPageObjectBlendMode::Normal,
                    OverlayBlendMode::Multiply => PdfPageObjectBlendMode::Multiply,
                })
                .map_err(pdf_error)?;
        }
        self.append_decorations(output, &mut page, reference, fonts)?;
        page.regenerate_content().map_err(pdf_error)?;
        Ok(())
    }

    pub(super) fn validate_output_overlay_budget(&self, pages: &[PageRef]) -> Result<(), String> {
        let mut total = 0_u64;
        for page in pages {
            self.validate_overlays(&page.overlays)?;
            let mut page_total = 0_u64;
            for overlay in &page.overlays {
                page_total += self.assets[&overlay.asset_id].decoded_size();
            }
            for edit in &page.content_edits {
                if let Some(id) = &edit.replacement_asset_id {
                    let asset = self
                        .assets
                        .get(id)
                        .ok_or_else(|| invalid("原文替换图片已失效，请重新导入。"))?;
                    page_total += asset.decoded_size();
                }
            }
            if page_total > 64 * 1024 * 1024 {
                return Err(invalid(
                    "本页新增与替换图片总解码量超过 64 MiB，请缩小图片或减少对象。",
                ));
            }
            total += page_total;
            if total > 256 * 1024 * 1024 {
                return Err(invalid(
                    "输出中的新增与替换图片总解码量超过 256 MiB，请缩小图片或分批保存。",
                ));
            }
        }
        Ok(())
    }
}
