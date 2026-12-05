// SPDX-License-Identifier: MIT OR Apache-2.0
use super::*;

fn reference(info: &DocumentInfo, index: u32, turn: u16) -> PageRef {
    PageRef {
        document_id: info.id.clone(),
        page_index: index,
        rotation: turn,
        overlays: vec![],
        content_edits: vec![],
        decorations: vec![],
    }
}

#[test]
fn native_text_edits_preserve_cmyk_and_special_colors() {
    use lopdf::{dictionary, Dictionary, Document, Object, Stream};

    let _serial = NATIVE_TEST_LOCK
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let mut engine = PdfEngine::new(native_pdfium());
    let temp = tempfile::tempdir().unwrap();
    let source_path = temp.path().join("print-colors.pdf");
    let mut pdf = Document::with_version("1.7");
    let pages = pdf.new_object_id();
    let font = pdf.add_object(dictionary! {
        "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
    });
    let mask = pdf.add_object(Stream::new(
        dictionary! {
            "Type" => "XObject", "Subtype" => "Form",
            "BBox" => vec![0.into(), 0.into(), 300.into(), 400.into()],
            "Group" => dictionary! { "S" => "Transparency", "CS" => "DeviceGray", "I" => true },
            "Resources" => Dictionary::new(),
        },
        b"0.5 g 0 0 300 400 re f".to_vec(),
    ));
    let content = pdf.add_object(Stream::new(
        Dictionary::new(),
        b"0 0 0 1 k 0 0 0 .1 scn 0 0 0 0 sc 0 0 300 400 re f
          q /Palette cs 1 scn 0 320 300 80 re f Q
          q /Fade gs 0 1 1 0 k 0 125 300 45 re f Q
          q 1.2 0 0 1.2 2 5 cm 5 16 105 45 re W n /Gradient sh Q
          q 70 0 0 24 4 90 cm BI /W 1 /H 1 /BPC 8 /CS /RGB ID \x00\xff\x00 EI Q
          1 1 1 rg BT /F1 22 Tf 25 351 Td (Fixture title) Tj ET
          0 0 0 1 K 0 0 1 0 SC 1 0 1 0 SCN 2 w 10 100 m 290 100 l S
          0 0 0 1 k BT /F1 22 Tf 25 200 Td (Fixture body) Tj ET"
            .to_vec(),
    ));
    let page_id = pdf.add_object(dictionary! {
        "Type" => "Page", "Parent" => pages, "MediaBox" => vec![0.into(), 0.into(), 300.into(), 400.into()],
        "Resources" => dictionary! {
            "Font" => dictionary! { "F1" => font },
            "ColorSpace" => dictionary! {
                "Palette" => vec!["Indexed".into(), "DeviceRGB".into(), 1.into(), Object::string_literal(vec![255, 255, 255, 140, 210, 94])],
            },
            "ExtGState" => dictionary! {
                "Fade" => dictionary! { "Type" => "ExtGState", "SMask" => dictionary! { "S" => "Luminosity", "G" => mask, "BC" => vec![0.into()] } },
            },
            "Shading" => dictionary! {
                "Gradient" => dictionary! {
                    "ShadingType" => 2, "ColorSpace" => "DeviceRGB",
                    "Coords" => vec![5.into(), 0.into(), 110.into(), 0.into()],
                    "Function" => dictionary! {
                        "FunctionType" => 2, "Domain" => vec![0.into(), 1.into()],
                        "C0" => vec![1.into(), 0.into(), 0.into()],
                        "C1" => vec![0.into(), 0.into(), 1.into()], "N" => 1,
                    },
                },
            },
        },
        "Contents" => content,
    });
    pdf.objects.insert(
        pages,
        dictionary! { "Type" => "Pages", "Kids" => vec![Object::Reference(page_id)], "Count" => 1 }
            .into(),
    );
    let catalog = pdf.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages });
    pdf.trailer.set("Root", catalog);
    pdf.save(&source_path).unwrap();
    let source_bytes = fs::read(&source_path).unwrap();
    let source = engine
        .open_document(source_path.to_str().unwrap(), None)
        .unwrap();
    let page = reference(&source, 0, 0);
    let title = engine
        .inspect_page_content(&page)
        .unwrap()
        .objects
        .into_iter()
        .find(|object| object.text.as_deref() == Some("Fixture title"))
        .unwrap();
    let baseline = engine.render_image(&page, 760).unwrap().to_rgb8();
    assert_eq!(baseline.get_pixel(40, 400).0, [255, 255, 255]);
    assert_eq!(baseline.get_pixel(40, 750).0, [0, 255, 0]);
    let gradient_sample = baseline.get_pixel(40, 910).0;
    assert!(gradient_sample[0] > 200 && gradient_sample[1] == 0 && gradient_sample[2] > 0);
    let mask_sample = baseline.get_pixel(40, 640).0;
    assert!(
        mask_sample[0] > 225 && (100..220).contains(&mask_sample[1]),
        "the source soft mask must be visible: {mask_sample:?}"
    );
    let mut recolored = page.clone();
    recolored.content_edits = serde_json::from_value(json!([{
        "objectIndex": title.object_index, "fingerprint": title.fingerprint, "fillColor": "#ff1133",
    }]))
    .unwrap();
    let recolored_raster = engine.render_image(&recolored, 760).unwrap().to_rgb8();
    let request: LineEditRequest = serde_json::from_value(json!({
        "page": page, "objects": [{"objectIndex": title.object_index, "fingerprint": title.fingerprint}],
        "bounds": title.bounds, "text": "New title", "fontSize": 22, "color": "#ffffff",
        "charSpacing": 0.7, "alignment": "left", "constrainWidth": false,
    })).unwrap();
    let preview = engine.preview_line_edit(&request).unwrap();
    assert_eq!(preview["canApply"], true);
    let preview_bytes = base64::engine::general_purpose::STANDARD
        .decode(
            preview["after"]["dataUrl"]
                .as_str()
                .unwrap()
                .split_once(',')
                .unwrap()
                .1,
        )
        .unwrap();
    let revised_raster = image::load_from_memory(&preview_bytes).unwrap().to_rgb8();
    let revised = engine
        .commit_line_preview(preview["token"].as_str().unwrap())
        .unwrap();
    let mut decorated = recolored.clone();
    decorated.decorations.push(PageDecoration {
        id: "footer".into(),
        kind: "number".into(),
        text: "1".into(),
        font_family: None,
        font_size: 10.0,
        color: "#222222".into(),
        opacity: 1.0,
        angle: 0.0,
        x: 0.9,
        y: 0.93,
        alignment: "center".into(),
    });
    let decorated_raster = engine.render_image(&decorated, 760).unwrap().to_rgb8();
    for (name, plan, edited) in [
        ("recolor.pdf", recolored, recolored_raster),
        ("line.pdf", reference(&revised, 0, 0), revised_raster),
        ("decorated.pdf", decorated, decorated_raster),
    ] {
        let path = temp.path().join(name);
        engine
            .save_document(path.to_str().unwrap(), &[plan])
            .unwrap();
        let saved = engine.open_document(path.to_str().unwrap(), None).unwrap();
        assert_eq!(
            edited,
            engine
                .render_image(&reference(&saved, 0, 0), 760)
                .unwrap()
                .to_rgb8()
        );
        for y in 0..edited.height() {
            assert_eq!(
                edited.get_pixel(40, y),
                baseline.get_pixel(40, y),
                "{name}: background at row {y}"
            );
        }
        assert_ne!(
            edited, baseline,
            "only unrelated page pixels should be preserved"
        );
        let saved_pdf = Document::load(path).unwrap();
        let stream = saved_pdf.get_page_content(*saved_pdf.get_pages().get(&1).unwrap());
        assert!(!stream
            .windows(b"JerrivellPreserveColor".len())
            .any(|bytes| bytes == b"JerrivellPreserveColor"));
    }
    assert_eq!(fs::read(source_path).unwrap(), source_bytes);
}

#[test]
fn native_text_edits_preserve_original_character_spacing() {
    let _serial = NATIVE_TEST_LOCK
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let mut engine = PdfEngine::new(native_pdfium());
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("original-spacing.pdf");
    let mut pdf = lopdf::Document::load_mem(&fixture("Unused", 360, 290, 0)).unwrap();
    let page_id = pdf.get_pages()[&1];
    pdf.change_page_content(
        page_id,
        b"BT /F1 20 Tf 1.8 Tc 25 235 Td (TITLE) Tj ET
          BT /F1 20 Tf 25 170 Td (FIRST) Tj 135 0 Td (SECOND) Tj ET
          q BT /F1 20 Tf -0.75 Tc 25 125 Td (THIRD) Tj ET Q
          BT /F1 20 Tf 25 80 Td (FOURTH) Tj ET"
            .to_vec(),
    )
    .unwrap();
    pdf.save(&path).unwrap();
    let original = fs::read(&path).unwrap();
    let source = engine.open_document(path.to_str().unwrap(), None).unwrap();
    let source_page = reference(&source, 0, 0);
    let objects = engine.inspect_page_content(&source_page).unwrap().objects;
    let title = objects
        .iter()
        .find(|object| object.text.as_deref() == Some("TITLE"))
        .unwrap();
    let mut recolor = source_page.clone();
    recolor.content_edits = serde_json::from_value(json!([{
        "objectIndex": title.object_index, "fingerprint": title.fingerprint, "fillColor": "#a00020",
    }]))
    .unwrap();
    let recolored = engine.render_image(&recolor, 760).unwrap().to_rgb8();
    let baseline = engine.render_image(&source_page, 760).unwrap().to_rgb8();

    let mut line_edit: LineEditRequest = serde_json::from_value(json!({
        "page": source_page,
        "objects": [{"objectIndex": title.object_index, "fingerprint": title.fingerprint}],
        "bounds": title.bounds, "text": "TITLE", "fontSize": 20, "color": "#004b79",
        "charSpacing": 0.0, "alignment": "left", "constrainWidth": false,
    }))
    .unwrap();
    let unspaced = engine.preview_line_edit(&line_edit).unwrap();
    line_edit.char_spacing = 3.0;
    let spaced = engine.preview_line_edit(&line_edit).unwrap();
    assert_eq!(spaced["canApply"], true);
    assert!(
        (spaced["textWidth"].as_f64().unwrap() - unspaced["textWidth"].as_f64().unwrap() - 12.0)
            .abs()
            < 0.1,
        "the replacement line must use the requested spacing instead of inheriting the source"
    );
    let preview = spaced["after"]["dataUrl"].as_str().unwrap();
    let preview = base64::engine::general_purpose::STANDARD
        .decode(preview.split_once(',').unwrap().1)
        .unwrap();
    let preview = image::load_from_memory(&preview).unwrap().to_rgb8();
    let revised = engine
        .commit_line_preview(spaced["token"].as_str().unwrap())
        .unwrap();

    for (name, plan, displayed, preserve_title_spacing) in [
        ("recolored.pdf", recolor, recolored, true),
        ("line.pdf", reference(&revised, 0, 0), preview, false),
    ] {
        let exported_path = temp.path().join(name);
        engine
            .save_document(exported_path.to_str().unwrap(), &[plan])
            .unwrap();
        let exported = engine
            .open_document(exported_path.to_str().unwrap(), None)
            .unwrap();
        let exported_page = reference(&exported, 0, 0);
        let output = engine.inspect_page_content(&exported_page).unwrap();
        let names = ["FIRST", "SECOND", "THIRD", "FOURTH", "TITLE"];
        for label in &names[..if preserve_title_spacing { 5 } else { 4 }] {
            let previous = objects
                .iter()
                .find(|object| object.text.as_deref() == Some(*label))
                .unwrap();
            let current = output
                .objects
                .iter()
                .find(|object| object.text.as_deref() == Some(*label))
                .unwrap();
            assert!(
                (current.bounds.x - previous.bounds.x).abs() < 0.0001
                    && (current.bounds.y - previous.bounds.y).abs() < 0.0001
                    && (current.bounds.width - previous.bounds.width).abs() < 0.0001,
                "{name} changed native text bounds for {label}: {:?} to {:?}",
                previous.bounds,
                current.bounds
            );
        }
        let reopened = engine.render_image(&exported_page, 760).unwrap().to_rgb8();
        assert_eq!(displayed, reopened, "{name}: preview and reopened output");
        assert_eq!(baseline.dimensions(), reopened.dimensions());
        let y = baseline.height() / 3;
        assert_eq!(
            image::imageops::crop_imm(&baseline, 0, y, baseline.width(), baseline.height() - y)
                .to_image(),
            image::imageops::crop_imm(&reopened, 0, y, reopened.width(), reopened.height() - y)
                .to_image(),
            "{name}: pixels below the edited line"
        );
        assert_ne!(
            baseline, reopened,
            "{name}: the requested edit must be visible"
        );
    }
    assert_eq!(fs::read(path).unwrap(), original);
}

#[test]
fn native_blank_images_crop_decorations_and_export_review() {
    let _serial = NATIVE_TEST_LOCK
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let pdfium = native_pdfium();
    let mut engine = PdfEngine::new(pdfium);
    let temp = tempfile::tempdir().unwrap();
    let blank = engine
        .generate_pages(&GeneratePages::Blank {
            width: 595.2756,
            height: 841.8898,
            count: 2,
        })
        .unwrap();
    assert_eq!(blank.page_count, 2);
    assert!(blank.path.starts_with("memory://"));
    let blank_page = reference(&blank, 0, 0);
    let report = engine
        .prepare_export(&[ExportPart {
            name: "blank.pdf".into(),
            pages: vec![blank_page.clone(), reference(&blank, 1, 90)],
        }])
        .unwrap();
    let target = temp.path().join("blank.pdf");
    let token = report["token"].as_str().unwrap();
    assert_eq!(report["pageCount"], 2);
    let saved = engine
        .save_prepared_export(token, &[target.to_string_lossy().into_owned()])
        .unwrap();
    assert_eq!(saved["succeeded"], 1);
    assert_eq!(
        fs::metadata(&target).unwrap().len(),
        report["totalBytes"].as_u64().unwrap()
    );
    assert!(engine
        .save_prepared_export(token, &[target.to_string_lossy().into_owned()])
        .is_err());
    assert_eq!(
        pdfium
            .load_pdf_from_file(&target, None)
            .unwrap()
            .pages()
            .get(1)
            .unwrap()
            .rotation()
            .unwrap()
            .as_degrees(),
        90.0
    );

    let image_path = temp.path().join("original.png");
    DynamicImage::ImageRgba8(image::RgbaImage::from_pixel(
        180,
        80,
        image::Rgba([30, 180, 50, 255]),
    ))
    .save(&image_path)
    .unwrap();
    let original = fs::read(&image_path).unwrap();
    let image_doc = engine
        .generate_pages(&GeneratePages::Images {
            paths: vec![image_path.to_string_lossy().into_owned()],
            paper: "a4".into(),
            margin: 20.0,
        })
        .unwrap();
    assert!(image_doc.pages[0].width > image_doc.pages[0].height);
    assert_eq!(original, fs::read(&image_path).unwrap());
    let alias = temp.path().join("image-alias.pdf");
    fs::hard_link(&image_path, &alias).unwrap();
    assert!(engine
        .save_document(alias.to_str().unwrap(), &[reference(&image_doc, 0, 0)])
        .is_err());

    let source_path = temp.path().join("geometry.pdf");
    fs::write(
        &source_path,
        fixture_with_crop("Geometry", 400, 300, 90, Some([20, 30, 380, 270])),
    )
    .unwrap();
    let source = engine
        .open_document(source_path.to_str().unwrap(), None)
        .unwrap();
    for turn in [0, 90, 180, 270] {
        let plan = reference(&source, 0, turn);
        let cropped = engine
            .generate_pages(&GeneratePages::Crop {
                pages: vec![plan],
                bounds: ContentBounds {
                    x: 0.1,
                    y: 0.2,
                    width: 0.6,
                    height: 0.5,
                },
            })
            .unwrap();
        let (w, h) = if turn % 180 == 0 {
            (source.pages[0].width, source.pages[0].height)
        } else {
            (source.pages[0].height, source.pages[0].width)
        };
        assert!(
            (cropped.pages[0].width - w * 0.6).abs() < 0.1,
            "turn {turn}: {} / {}",
            cropped.pages[0].width,
            w * 0.6
        );
        assert!((cropped.pages[0].height - h * 0.5).abs() < 0.1);
        assert!(!engine
            .render_page(&reference(&cropped, 0, 0), 400)
            .unwrap()
            .data_url
            .is_empty());
    }
    let mut numbered = reference(&source, 0, 90);
    numbered.decorations = vec![
        PageDecoration {
            id: "number".into(),
            kind: "number".into(),
            text: "7 / 9".into(),
            font_family: None,
            font_size: 12.0,
            color: "#334455".into(),
            opacity: 1.0,
            angle: 0.0,
            x: 0.5,
            y: 0.9,
            alignment: "center".into(),
        },
        PageDecoration {
            id: "watermark".into(),
            kind: "watermark".into(),
            text: "INTERNAL".into(),
            font_family: None,
            font_size: 20.0,
            color: "#667788".into(),
            opacity: 0.2,
            angle: -30.0,
            x: 0.5,
            y: 0.5,
            alignment: "center".into(),
        },
    ];
    let diagnostic =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../test-results/0.6.0/diagnostic");
    fs::create_dir_all(&diagnostic).unwrap();
    let prepared = engine.prepare_document(&[numbered.clone()]).unwrap();
    let decoration_bytes = prepared.save_to_bytes().unwrap();
    fs::write(diagnostic.join("decorations.pdf"), &decoration_bytes).unwrap();
    drop(prepared);
    let reloaded = engine
        .add_generated_source(decoration_bytes, "reload.pdf")
        .unwrap();
    let reloaded_text = engine
        .page_content_text(&reference(&reloaded, 0, 0))
        .unwrap();
    assert!(reloaded_text.contains("7 / 9") && reloaded_text.contains("INTERNAL"));
    let text = engine.page_content_text(&numbered).unwrap();
    assert!(text.contains("7 / 9"), "text: {text:?}");
    assert!(text.contains("INTERNAL"), "text: {text:?}");
    engine.render_page(&numbered, 700).unwrap();
    let mut invalid = numbered.clone();
    invalid.decorations[0].x = 2.0;
    assert!(engine.prepare_document(&[invalid]).is_err());
    let batches = engine
        .prepare_export(&[
            ExportPart {
                name: "one.pdf".into(),
                pages: vec![numbered.clone()],
            },
            ExportPart {
                name: "two.pdf".into(),
                pages: vec![blank_page],
            },
        ])
        .unwrap();
    let one = temp.path().join("one.pdf");
    let two = temp.path().join("two.pdf");
    fs::write(&two, b"keep").unwrap();
    assert!(engine
        .save_prepared_export(
            batches["token"].as_str().unwrap(),
            &[
                one.to_string_lossy().into_owned(),
                two.to_string_lossy().into_owned()
            ]
        )
        .is_err());
    assert!(!one.exists());
    assert_eq!(fs::read(&two).unwrap(), b"keep");
    engine.discard_export(batches["token"].as_str().unwrap());
}

#[test]
fn native_text_line_spacing_preview_alignment_and_overflow() {
    let _serial = NATIVE_TEST_LOCK
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let pdfium = native_pdfium();
    let mut engine = PdfEngine::new(pdfium);
    let temp = tempfile::tempdir().unwrap();
    let mut document = pdfium.create_new_pdf().unwrap();
    let font = document.fonts_mut().helvetica();
    let mut page = document
        .pages_mut()
        .create_page_at_end(PdfPagePaperSize::new_custom(
            PdfPoints::new(400.0),
            PdfPoints::new(300.0),
        ))
        .unwrap();
    page.objects_mut()
        .create_text_object(
            PdfPoints::new(40.0),
            PdfPoints::new(220.0),
            "HEL",
            font,
            PdfPoints::new(20.0),
        )
        .unwrap();
    page.objects_mut()
        .create_text_object(
            PdfPoints::new(79.0),
            PdfPoints::new(220.0),
            "LO",
            font,
            PdfPoints::new(20.0),
        )
        .unwrap();
    page.objects_mut()
        .create_text_object(
            PdfPoints::new(40.0),
            PdfPoints::new(60.0),
            "KEEP",
            font,
            PdfPoints::new(12.0),
        )
        .unwrap();
    for (x, y, value) in [
        (40.0, 140.0, "X"),
        (70.0, 140.0, "Y"),
        (40.0, 100.0, "REAL SPACE"),
    ] {
        page.objects_mut()
            .create_text_object(
                PdfPoints::new(x),
                PdfPoints::new(y),
                value,
                font,
                PdfPoints::new(12.0),
            )
            .unwrap();
    }
    page.regenerate_content().unwrap();
    drop(page);
    let path = temp.path().join("fragments.pdf");
    let original = document.save_to_bytes().unwrap();
    fs::write(&path, &original).unwrap();
    drop(document);
    let source = engine.open_document(path.to_str().unwrap(), None).unwrap();
    let plan = reference(&source, 0, 0);
    let inspection = engine.inspect_page_content(&plan).unwrap();
    let fragments: Vec<_> = inspection
        .objects
        .iter()
        .filter(|object| matches!(object.text.as_deref(), Some("HEL" | "LO")))
        .collect();
    assert_eq!(fragments.len(), 2);
    assert!(fragments
        .iter()
        .all(|object| object.text_angle.unwrap().abs() < 0.01));
    let x = fragments
        .iter()
        .map(|object| object.bounds.x)
        .fold(f32::INFINITY, f32::min);
    let y = fragments
        .iter()
        .map(|object| object.bounds.y)
        .fold(f32::INFINITY, f32::min);
    let right = fragments
        .iter()
        .map(|object| object.bounds.x + object.bounds.width)
        .fold(0.0_f32, f32::max);
    let bottom = fragments
        .iter()
        .map(|object| object.bounds.y + object.bounds.height)
        .fold(0.0_f32, f32::max);
    let mut request = LineEditRequest {
        page: plan.clone(),
        objects: fragments
            .iter()
            .map(|object| LineObjectRef {
                object_index: object.object_index,
                fingerprint: object.fingerprint.clone(),
            })
            .collect(),
        bounds: ContentBounds {
            x,
            y,
            width: right - x,
            height: bottom - y,
        },
        text: "HELLO".into(),
        font_family: None,
        font_size: 20.0,
        color: "#224466".into(),
        char_spacing: 0.0,
        alignment: "left".into(),
        constrain_width: false,
        target_bounds: None,
        bold: None,
        italic: None,
        opacity: 1.0,
        underline: false,
        strikeout: false,
    };
    let narrow = engine.preview_line_edit(&request).unwrap();
    assert!(
        narrow.get("before").is_none(),
        "line previews must render and return only the edited page"
    );
    assert_eq!(narrow["canApply"], true);
    request.char_spacing = 3.0;
    request.alignment = "center".into();
    let expanded = engine.preview_line_edit(&request).unwrap();
    let diagnostic =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../test-results/0.6.0/diagnostic");
    fs::create_dir_all(&diagnostic).unwrap();
    fs::write(
        diagnostic.join("line.pdf"),
        &engine.prepared_line.as_ref().unwrap().bytes,
    )
    .unwrap();
    assert!(
        expanded["textWidth"].as_f64().unwrap() > narrow["textWidth"].as_f64().unwrap() + 10.0,
        "width narrow {:?}, wide {:?}",
        narrow["textWidth"],
        expanded["textWidth"]
    );
    assert_eq!(expanded["canApply"], true);
    assert_eq!(expanded["overflowLine"], true);
    assert!(engine
        .commit_line_preview(narrow["token"].as_str().unwrap())
        .is_err());
    let edited = engine
        .commit_line_preview(expanded["token"].as_str().unwrap())
        .unwrap();
    let result = engine
        .inspect_page_content(&reference(&edited, 0, 0))
        .unwrap();
    assert_eq!(
        result
            .objects
            .iter()
            .filter(|object| object.kind == "text")
            .count(),
        5,
        "Join the two fragments and preserve the four other text objects"
    );
    assert!(result
        .objects
        .iter()
        .any(|object| object.text.as_deref() == Some("HELLO")));
    assert!(result
        .objects
        .iter()
        .any(|object| object.text.as_deref() == Some("KEEP")));
    let new_line = result
        .objects
        .iter()
        .find(|object| object.text.as_deref() == Some("HELLO"))
        .unwrap();
    assert!(
        ((new_line.bounds.x + new_line.bounds.width / 2.0)
            - (request.bounds.x + request.bounds.width / 2.0))
            .abs()
            < 0.001
    );
    let mut with_decoration = reference(&edited, 0, 0);
    with_decoration.decorations = vec![PageDecoration {
        id: "continued".into(),
        kind: "number".into(),
        text: "1".into(),
        font_family: None,
        font_size: 10.0,
        color: "#222222".into(),
        opacity: 1.0,
        angle: 0.0,
        x: 0.5,
        y: 0.95,
        alignment: "center".into(),
    }];
    let continued_path = temp.path().join("continued.pdf");
    engine
        .save_document(continued_path.to_str().unwrap(), &[with_decoration])
        .unwrap();
    let continued = engine
        .open_document(continued_path.to_str().unwrap(), None)
        .unwrap();
    let continued_objects = engine
        .inspect_page_content(&reference(&continued, 0, 0))
        .unwrap();
    let continued_line = continued_objects
        .objects
        .iter()
        .find(|object| object.text.as_deref() == Some("HELLO"))
        .unwrap();
    assert!(
        (continued_line.bounds.width - new_line.bounds.width).abs() < 0.001,
        "Letter spacing must survive subsequent edits and save"
    );
    request.font_family = Some("Arial".into());
    request.bold = Some(true);
    request.italic = Some(true);
    request.opacity = 0.6;
    request.underline = true;
    request.strikeout = true;
    request.target_bounds = Some(ContentBounds {
        x: 0.10,
        y: 0.35,
        width: 0.70,
        height: 0.20,
    });
    request.alignment = "right".into();
    let styled = engine.preview_line_edit(&request).unwrap();
    assert_eq!(styled["canApply"], true);
    assert!(styled.get("before").is_none());
    let styled_document = engine
        .commit_line_preview(styled["token"].as_str().unwrap())
        .unwrap();
    let styled_info = engine
        .inspect_page_content(&reference(&styled_document, 0, 0))
        .unwrap();
    let styled_line = styled_info
        .objects
        .iter()
        .find(|object| object.text.as_deref() == Some("HELLO"))
        .unwrap();
    assert_eq!(styled_line.bold, Some(true));
    assert_eq!(styled_line.italic, Some(true));
    assert!((styled_line.opacity.unwrap() - 0.6).abs() < 0.005);
    assert!((styled_line.bounds.x + styled_line.bounds.width - 0.8).abs() < 0.001);
    assert_eq!(
        styled_info
            .objects
            .iter()
            .filter(|object| object.kind == "path")
            .count(),
        2,
        "underline and strikeout must be vector paths"
    );
    let styled_text = engine
        .page_content_text(&reference(&styled_document, 0, 0))
        .unwrap();
    assert!(
        styled_text.contains("H E L L O"),
        "Styled line page extraction: {styled_text:?}"
    );
    assert!(
        styled_text.contains("REAL SPACE"),
        "Keep actual encoded spaces: {styled_text:?}"
    );
    assert!(
        styled_text.contains("X Y"),
        "Keep separators between positioned objects: {styled_text:?}"
    );
    assert_eq!(
        engine
            .search_document(&styled_document.id, "HELLO")
            .unwrap()
            .len(),
        1
    );
    assert!(engine
        .search_document(&styled_document.id, "XY")
        .unwrap()
        .is_empty());
    assert!(engine
        .search_document(&styled_document.id, "REALSPACE")
        .unwrap()
        .is_empty());
    let spaced_matches = engine
        .search_pages(&[reference(&styled_document, 0, 0)], "HELLO")
        .unwrap();
    assert_eq!(spaced_matches.len(), 1);
    assert_eq!(spaced_matches[0].match_count, 1);
    assert!(
        !spaced_matches[0].rects.is_empty(),
        "Inferred letter spacing retains highlight geometry"
    );
    let styled_path = temp.path().join("styled-search.pdf");
    engine
        .save_document(
            styled_path.to_str().unwrap(),
            &[reference(&styled_document, 0, 0)],
        )
        .unwrap();
    let reopened_style = engine
        .open_document(styled_path.to_str().unwrap(), None)
        .unwrap();
    assert_eq!(
        engine
            .search_document(&reopened_style.id, "HELLO")
            .unwrap()
            .len(),
        1,
        "Spaced letters remain searchable after reopening"
    );
    let cropped_style = engine
        .generate_pages(&GeneratePages::Crop {
            pages: vec![reference(&styled_document, 0, 0)],
            bounds: ContentBounds {
                x: 0.0,
                y: 0.0,
                width: 0.4,
                height: 1.0,
            },
        })
        .unwrap();
    assert!(
        engine
            .search_document(&cropped_style.id, "HELLO")
            .unwrap()
            .is_empty(),
        "Search must not reveal letters excluded by the visible crop"
    );
    assert_eq!(
        engine
            .search_document(&styled_document.id, "H E L L O")
            .unwrap()
            .len(),
        1,
        "Explicit whitespace queries keep native extraction behavior"
    );
    assert_eq!(
        engine
            .search_document(&styled_document.id, "REAL SPACE")
            .unwrap()
            .len(),
        1
    );
    assert_eq!(
        engine
            .search_document(&styled_document.id, "X Y")
            .unwrap()
            .len(),
        1
    );
    request.text = "H E L L O".into();
    assert!(
        engine.preview_line_edit(&request).is_err(),
        "Ambiguous encoded/generated whitespace must still fail exact mapping validation"
    );
    request.text = "HELLO".into();
    request.opacity = 0.0;
    assert!(engine.preview_line_edit(&request).is_err());
    request.opacity = 1.0;
    request.font_family = None;
    assert!(
        engine.preview_line_edit(&request).is_err(),
        "source fonts cannot silently acquire synthetic styles"
    );
    request.bold = None;
    request.italic = None;
    request.underline = false;
    request.strikeout = false;
    request.target_bounds = None;
    request.text = "X".repeat(100);
    request.char_spacing = 5.0;
    request.constrain_width = true;
    let overflow = engine.preview_line_edit(&request).unwrap();
    assert_eq!(overflow["overflowPage"], true);
    assert_eq!(overflow["canApply"], false);
    assert!(engine
        .commit_line_preview(overflow["token"].as_str().unwrap())
        .is_err());
    assert_eq!(fs::read(path).unwrap(), original);
}
