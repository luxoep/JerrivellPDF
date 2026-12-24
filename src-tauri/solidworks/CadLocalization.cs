// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Text.RegularExpressions;
using ConversionMaster.Core;
using ConversionMaster.SolidWorks;

internal static class CadLocalization
{
    private static readonly Dictionary<string, string> Messages = new(StringComparer.Ordinal)
    {
        ["SOLIDWORKS 请求过大。"] = "The SOLIDWORKS request is too large.",
        ["SOLIDWORKS 请求格式无效。"] = "The SOLIDWORKS request format is invalid.",
        ["SOLIDWORKS 请求编号无效。"] = "The SOLIDWORKS request ID is invalid.",
        ["未知的 SOLIDWORKS 请求。"] = "Unknown SOLIDWORKS command.",
        ["已有 SOLIDWORKS 任务正在运行。"] = "Another SOLIDWORKS task is already running.",
        ["请先完成工程图验证，再导出 PDF。"] = "Verify the drawings before exporting a PDF.",
        ["当前对比结果已失效，请重新对比再导出 PDF。"] = "The comparison is no longer current. Compare the selected versions again before exporting a PDF.",
        ["PDF 导出范围无效。"] = "The PDF export scope is invalid.",
        ["请等待当前 SOLIDWORKS 任务完成。"] = "Wait for the current SOLIDWORKS task to finish.",
        ["请选择 .SLDDRW 工程图。"] = "Choose a .SLDDRW drawing.",
        ["请选择两份不同的工程图。"] = "Choose two different drawings.",
        ["请选择英寸制原图和毫米制目标图。"] = "Choose an inch drawing as the source and a millimeter drawing as the target.",
        ["PDM_HISTORY_UNIT: 两个版本必须使用相同且可确认的英寸或毫米单位。"] = "PDM_HISTORY_UNIT: Both versions must use the same identifiable inch or millimeter units.",
        ["PDM_HISTORY_INPUT_CHANGED: 本次使用的图纸副本在读取期间发生变化，请重新比较。"] = "PDM_HISTORY_INPUT_CHANGED: A drawing copy changed while being read. Run the comparison again.",
        ["PDM_HISTORY_EXPORT_NOT_READY: 请先完成 PDM 历史对比再导出 PDF。"] = "Complete a PDM version comparison before exporting a PDF.",
        ["PDM_VERSION_SELECTION: 请选择两个不同的签入版本，或选择本地已保存草稿。"] = "PDM_VERSION_SELECTION: Choose two different checked-in versions or a saved local draft.",
        ["请选择 .pdf 输出文件。"] = "Choose a .pdf destination.",
        ["PDF 路径不完整。"] = "The PDF path is incomplete.",
        ["输出 PDF 已存在，请选择新的文件名。"] = "The PDF already exists. Choose a different file name.",
        ["工程图在验证后已修改，请重新验证再导出。"] = "A drawing changed after verification. Verify the drawings again before exporting.",
        ["请选择本机固定磁盘上的工程图或 PDF 文件。"] = "Choose drawing or PDF files on a local fixed drive.",
        ["请选择同步目录以外的本机工程图或 PDF 文件。"] = "Choose local drawing or PDF files outside a synced folder.",
        ["找不到 SOLIDWORKS Design 2026 的本机 COM 注册。"] = "SOLIDWORKS Design 2026 is not registered on this PC.",
        ["找不到 SOLIDWORKS Design 2026 的 COM 注册。"] = "SOLIDWORKS Design 2026 is not registered on this PC.",
        ["SOLIDWORKS Design 2026 的安装路径无法识别。"] = "The SOLIDWORKS Design 2026 installation path could not be found.",
        ["安装目录中的 SOLIDWORKS Interop 与 2026 版不匹配。"] = "The installed SOLIDWORKS interop files do not match the 2026 version.",
        ["SOLIDWORKS Design 2026 的本机 API 文件不完整，请确认安装包含 api\\redist。"] = "The SOLIDWORKS Design 2026 API files are incomplete. Check that the installation includes api\\redist.",
        ["无法启动 SOLIDWORKS。请检查本机许可和安装状态。"] = "Could not start SOLIDWORKS. Check its installation and license.",
        ["SOLIDWORKS 中存在同名工程图。关闭同名图纸后重试。"] = "A drawing with the same name is open in SOLIDWORKS. Close it and try again.",
        ["校审副本以只读方式打开。"] = "The review copy opened as read-only.",
        ["SOLIDWORKS 没有返回完整的模型引用路径。"] = "SOLIDWORKS did not return complete reference paths.",
        ["SOLIDWORKS 无法禁用外部模型查找。"] = "SOLIDWORKS could not disable external model lookup.",
        ["SOLIDWORKS 未返回工程图的页和视图。"] = "SOLIDWORKS did not return any drawing sheets or views.",
        ["工程图没有可读取的图纸页。"] = "The drawing contains no readable sheets.",
        ["无法移除未能定位引线的校审旁注。"] = "Could not remove a review note whose leader could not be placed.",
        ["工程图没有可用的图层管理器。"] = "The drawing has no available layer manager.",
        ["无法创建校审图层。"] = "Could not create the review layer.",
        ["SOLIDWORKS 未能插入原生旁注。"] = "SOLIDWORKS could not insert a review note.",
        ["SOLIDWORKS 无法定位校审旁注。"] = "SOLIDWORKS could not place a review note.",
        ["无法核对校审副本的视图引用。"] = "Could not verify the view references in the review copy.",
        ["校审副本缺少原图的一部分视图。"] = "Some views from the original drawing are missing in the review copy.",
        ["校审副本的图纸页与原图不同。"] = "The sheets in the review copy differ from the original drawing.",
        ["SOLIDWORKS 未提供 PDF 导出接口。"] = "SOLIDWORKS did not provide a PDF export interface.",
        ["SOLIDWORKS 无法设置 PDF 图纸页列表。"] = "SOLIDWORKS could not set the PDF sheet list.",
        ["导出文件没有有效的 PDF 文件头。"] = "The exported file does not have a valid PDF header.",

        ["连接 SOLIDWORKS，读取英制原图"] = "Connecting to SOLIDWORKS and reading the inch drawing",
        ["读取公制目标图"] = "Reading the metric drawing",
        ["匹配标注并核对换算"] = "Matching annotations and verifying conversions",
        ["读取 PDM 签入版本"] = "Reading checked-in versions from PDM",
        ["从 PDM 读取所选版本"] = "Reading the selected versions from PDM",
        ["读取历史基准工程图"] = "Reading the baseline drawing revision",
        ["读取历史目标工程图"] = "Reading the target drawing revision",
        ["匹配已保存的图纸标注"] = "Matching saved drawing annotations",
        ["从 PDM 重新读取目标工程图"] = "Retrieving the exact target drawing from PDM",
        ["创建公制工程图校审副本"] = "Creating a review copy of the metric drawing",
        ["创建历史目标工程图校审副本"] = "Creating a review copy of the target drawing revision",
        ["在公制工程图上布置旁注与图例"] = "Placing review notes and a legend on the metric drawing",
        ["在历史目标工程图上布置旁注与图例"] = "Placing review notes and a legend on the target drawing revision",
        ["保存带原生旁注的校审副本"] = "Saving the annotated drawing copy",
        ["SOLIDWORKS 正在导出 PDF"] = "SOLIDWORKS is exporting the PDF",
        ["PDF 已保存"] = "PDF saved",

        ["图纸标注"] = "Drawing annotation",
        ["尺寸"] = "Dimension",
        ["直径尺寸"] = "Diameter dimension",
        ["半径尺寸"] = "Radius dimension",
        ["角度"] = "Angle",
        ["倒角"] = "Chamfer",
        ["角度说明"] = "Angle note",
        ["形位公差"] = "Geometric tolerance",
        ["粗糙度"] = "Surface roughness",
        ["粗糙度 Ra"] = "Ra surface roughness",
        ["文字标注"] = "Drawing note",
        ["螺纹孔说明"] = "Threaded hole note",
        ["孔标注"] = "Hole callout",
        ["混排尺寸"] = "Mixed dimensions",
        ["混排文字"] = "Mixed text",
        ["重量"] = "Weight",
        ["面积"] = "Area",
        ["待确认"] = "Needs review",
        ["同页、同视图、相同标注标识"] = "Same sheet, view and annotation identifier",
        ["同页同视图的唯一说明或公差框结构"] = "Unique note or tolerance frame structure on the same sheet and view",
        ["同页同视图的相互唯一位置匹配"] = "Mutually unique positions on the same sheet and view",
        ["公制图无可靠对应，请核对漏标或位置。"] = "No reliable match in the metric drawing. Check for a missing or moved annotation.",
        ["英制图无可靠对应，请核对多标或位置。"] = "No reliable match in the inch drawing. Check for an extra or moved annotation.",
        ["公差框的形位符号、修饰符、基准或分框结构不同。"] = "The GD&T symbol, modifier, datum or frame structure differs.",
        ["螺纹规格、孔数量或说明文字不同。"] = "The thread specification, hole count or note differs.",
        ["粗糙度的参数、符号或数值栏位不同。"] = "The roughness parameter, symbol or value field differs.",
        ["说明文字、编号或尺寸分组不同。"] = "The note, identifier or dimension grouping differs.",
        ["说明文字一致。"] = "The notes match.",
        ["图纸单位说明已转换。"] = "The drawing unit label was converted.",
        ["纯数字说明可能为 Ra，请核对参数和单位。"] = "This number may be an Ra value. Confirm its parameter and units.",
        ["纯数字说明可能为尺寸，请核对含义和单位。"] = "This number may be a length. Confirm its meaning and units.",
        ["螺纹规格未能完整识别。"] = "The thread designation could not be read completely.",
        ["标注文字、符号或尺寸分组不同。"] = "The annotation text, symbol or dimension grouping differs.",
        ["图面数值分组无法对应。"] = "The displayed numeric groups could not be matched.",
        ["螺纹规格及说明文字一致。"] = "The thread specification and note match.",
        ["未读到可核验的数值。"] = "No verifiable value was found.",
        ["英制标注的单位与换算方向不符。"] = "The inch annotation unit does not match the conversion direction.",
        ["角度值一致。"] = "The angles match.",
        ["符合粗糙度对照表。"] = "Matches the roughness table.",
        ["螺纹孔区间缺少明确上下限。"] = "The threaded hole has no identifiable lower and upper limits.",
        ["英制标注无小数位，目标精度待确认。"] = "The inch annotation has no decimal places. The target precision needs review.",
        ["换算值处于舍入中点，圆整方式待确认。"] = "The converted value falls on a midpoint. Check the rounding method.",
        ["公制精度无法表示区间内的上下限。"] = "The metric precision cannot represent both limits within the original range.",
        ["上下限按规则向内圆整。"] = "Both limits were rounded inward.",
        ["符合单位换算及公制图显示精度。"] = "Matches the conversion at the displayed metric precision.",
        ["数值与显示精度符合规则。"] = "The converted value and displayed precision match.",
        ["图面文字不足以可靠提取数值和小数位。"] = "The drawing text does not reliably show the values and decimal places.",
        ["图纸未保存可读取的尺寸或公差类型，需要复核。"] = "The saved drawing does not show a readable dimension or tolerance type. Review it manually.",
        ["尺寸值被覆盖或隐藏。"] = "The dimension value is overridden or hidden.",
        ["标注使用了与图纸不同的单位。"] = "The annotation uses units that differ from the drawing units.",
        ["角度采用弧度或度分秒格式，需要核对。"] = "Check the angle given in radians or degrees, minutes and seconds.",
        ["这种尺寸或公差形式需要人工复核。"] = "Review this dimension or tolerance format manually.",
        ["无法从图面确定名义值和上下公差。"] = "The drawing does not identify the nominal value and both tolerance limits.",
        ["公差框数值或分框结构待确认。"] = "Check the tolerance-frame value or structure.",
        ["公差框的第二个公差值无法读取。"] = "The second tolerance value in the frame could not be read.",
        ["公差框结构未能从原生标注读出。"] = "The drawing annotation did not provide the tolerance-frame structure.",
        ["未读到可核验的公差框数值。"] = "No verifiable tolerance-frame value was found.",
        ["粗糙度参数或数值格式待确认。"] = "Check the roughness parameter or value format.",
        ["粗糙度符号未读到 Ra 数值。"] = "No Ra value was found in the surface roughness symbol.",
        ["标注已悬空。"] = "The annotation is dangling.",
        ["所在视图的参考模型未解析。"] = "The drawing view's reference model could not be resolved.",
        ["粗糙度对照表适用于 Ra，请核对其他参数。"] = "The roughness table applies to Ra. Check other parameters manually.",
        ["孔说明含有无法确定用途的数值。"] = "The hole callout contains a value whose purpose could not be determined.",
        ["孔说明未读到可核验的尺寸。"] = "No verifiable dimension was found in the hole callout.",
        ["混排文字含有无法归组的尺寸数值。"] = "Some dimensions in the mixed text could not be assigned to a group.",
    };

    private static readonly (Regex Pattern, string Text)[] DynamicMessages = new (string, string)[]
    {
        ("^SOLIDWORKS 请求缺少有效的 (.+)。$", "The SOLIDWORKS request is missing a valid $1."),
        ("^COM 当前连接版本为 (.+)。第一版需要 SOLIDWORKS Design 2026。$", "The connected SOLIDWORKS version is $1. SOLIDWORKS Design 2026 is required."),
        ("^《(.+)》有未保存的修改。请保存后重新验证。$", "The drawing ‘$1’ contains unsaved changes. Save it and verify again."),
        ("^无法打开《(.+)》。SOLIDWORKS 返回错误 (-?\\d+)、警告 (-?\\d+)。$", "Could not open ‘$1’. SOLIDWORKS error $2, warning $3."),
        ("^找不到本机模型引用《(.+)》，请补齐引用后重试。$", "The referenced model ‘$1’ is missing locally. Restore the reference and try again."),
        ("^SOLIDWORKS 无法激活校审副本（(-?\\d+)）。$", "SOLIDWORKS could not activate the review copy (error $1)."),
        ("^《(.+)》需要使用完整解析模式打开。$", "The drawing ‘$1’ must be opened in resolved mode."),
        ("^读取期间《(.+)》已修改，请重新验证。$", "The drawing ‘$1’ changed while being read. Verify the drawings again."),
        ("^找不到《(.+)》。$", "Could not find ‘$1’."),
        ("^《(.+)》尚未存储在本机，或其路径经过链接。$", "‘$1’ is unavailable locally or its path contains a link."),
        ("^(.+) 的打开状态为错误 (-?\\d+)、警告 (-?\\d+)。$", "SOLIDWORKS opened ‘$1’ with error $2 and warning $3."),
        ("^无法读取图纸页《(.+)》的尺寸。$", "Could not read the dimensions of sheet ‘$1’."),
        ("^图纸页《(.+)》的宽度或高度无效。$", "Sheet ‘$1’ has an invalid width or height."),
        ("^读取 (.+)$", "Reading $1"),
        ("^(.+) 的参考模型未解析。$", "The reference model for $1 could not be resolved."),
        ("^(.+) 有表格无法读取。$", "A table on $1 could not be read."),
        ("^读取标注失败（(0x[0-9A-Fa-f]+)）。$", "Could not read the annotation ($1)."),
        ("^(.+) 中未读到可比较的原生标注。$", "No comparable drawing annotations were found in ‘$1’."),
        ("^未能保存校审副本（错误 (-?\\d+)，警告 (-?\\d+)）。$", "Could not save the review copy (SOLIDWORKS error $1, warning $2)."),
        ("^无法激活校审副本中的图纸页《(.+)》。$", "Could not activate sheet ‘$1’ in the review copy."),
        ("^校审副本的模型引用与原图不同（(.+)）。$", "The model reference for $1 differs between the original and the review copy."),
        ("^PDF 导出失败（错误 (-?\\d+)，警告 (-?\\d+)）。$", "SOLIDWORKS could not export the PDF (error $1, warning $2)."),
        ("^无法以详图模式读取《(.+)》。请在 SOLIDWORKS 中保存带详图数据的工程图后重试（错误 (-?\\d+)，警告 (-?\\d+)）。$", "Could not read ‘$1’ in Detailing Mode (SOLIDWORKS error $2, warning $3). Save it in SOLIDWORKS with detailing data and try again."),
        ("^《(.+)》已在 SOLIDWORKS 中以其他模式打开。请关闭该图纸后重试。$", "‘$1’ is already open in SOLIDWORKS in another mode. Close it and try again."),
        ("^《(.+)》未读到已保存的原生标注。请确认工程图已保存详图数据。$", "No saved annotations were found in ‘$1’. Check that the drawing was saved with detailing data."),
        ("^《(.+)》未以详图模式或分离模式打开。请在 SOLIDWORKS 中关闭该图纸，或保存带详图数据的工程图后重试。$", "‘$1’ is not open in Detailing Mode or as a detached drawing. Close it in SOLIDWORKS, or save it with detailing data, then try again."),
        ("^角度应保持 (.+)。$", "The angle should remain $1."),
        ("^粗糙度对照表未覆盖 (.+)。$", "The roughness table does not cover $1."),
        ("^粗糙度对照值应为 (.+)。$", "The expected roughness is $1."),
        ("^公制标注单位应为 ([^，]+)，应为 (.+)。$", "The metric annotation should use $1. Expected value $2."),
        ("^公制标注单位应为 (.+)。$", "The metric annotation should use $1."),
        ("^上下限外扩，应为 (.+)。$", "Both limits widen the original range. Expected $1."),
        ("^下限外扩，应为 (.+)。$", "The lower limit widens the original range. Expected $1."),
        ("^上限外扩，应为 (.+)。$", "The upper limit widens the original range. Expected $1."),
        ("^公制精度不符，应为 (.+)。$", "The metric precision differs. Expected $1."),
        ("^螺纹区间向内圆整不符，应为 (.+)。$", "The thread range was not rounded inward as required. Expected $1."),
        ("^换算值和精度不符，应为 (.+)。$", "The converted value and precision differ. Expected $1."),
        ("^换算值不符，应为 (.+)。$", "The converted value differs. Expected $1."),
    }.Select(item => (new Regex(item.Item1, RegexOptions.CultureInvariant | RegexOptions.NonBacktracking), item.Item2)).ToArray();

    private static readonly Dictionary<string, string> MeasurementLabels = new(StringComparer.Ordinal)
    {
        ["螺纹深度"] = "Thread depth",
        ["孔深"] = "Hole depth",
        ["沉头直径"] = "Countersink diameter",
        ["沉孔直径"] = "Counterbore diameter",
        ["孔径"] = "Hole diameter",
        ["倒角尺寸"] = "Chamfer length",
        ["倒角角度"] = "Chamfer angle",
        ["弦长"] = "Chord length",
        ["螺纹规格"] = "Thread",
        ["厚度"] = "Thickness",
        ["直径"] = "Diameter",
        ["镀前尺寸"] = "Before plating",
        ["镀后尺寸"] = "After plating",
        ["最大粗糙度"] = "Maximum roughness",
        ["最小粗糙度"] = "Minimum roughness",
    };

    private static readonly Regex NumberedLabel = new(@"^(?:第(\d+)(组尺寸|框)|粗糙度(\d+)) (.+)$", RegexOptions.CultureInvariant);
    private static readonly Regex SentenceBoundary = new(@"(?<=。)\s*", RegexOptions.CultureInvariant);
    private static readonly Regex Han = new(@"[\u3400-\u9FFF]", RegexOptions.CultureInvariant);

    public static string Status(CheckStatus status) => status switch
    {
        CheckStatus.Difference => "Difference",
        CheckStatus.Review => "Needs review",
        _ => "Passed",
    };

    public static string Name(ValidationRow row) => Messages.GetValueOrDefault(row.Name) ?? (row.Category switch
    {
        MarkKind.Thread => "Threaded hole note",
        MarkKind.GeometricTolerance => "Geometric tolerance",
        MarkKind.Roughness => "Surface roughness",
        MarkKind.Angle => "Angle",
        MarkKind.Mass => "Weight",
        MarkKind.Area => "Area",
        MarkKind.MixedText => "Drawing note",
        _ => "Dimension",
    });

    public static string DrawingLabel(DrawingMark? mark) => mark switch
    {
        null => "—",
        { DisplayText: "读取失败", ReviewReason: { } issue } when issue.StartsWith("读取标注失败（", StringComparison.Ordinal) => "Read failed",
        _ => mark.DisplayText,
    };

    public static string Values(string text) => string.Join(" · ",
        text.Split(" · ").Select(part => WithLabel(part, value => value)));

    public static string Evidence(string text)
    {
        if (Translated(text) is { } known) return known;
        return string.Join(" · ", text.Split(" · ").Select(part => string.Join(" ",
            SentenceBoundary.Split(part).Where(sentence => sentence.Length > 0).Select(Clause))));
    }

    public static string Progress(string text, bool exporting) => Translated(text) ??
        (exporting ? "Exporting the drawing review" : "Verifying the drawings");

    public static string Warning(string text) => Translated(text) ??
        (Han.IsMatch(text) ? "SOLIDWORKS reported an issue while reading this drawing." : text);

    public static string Error(Exception error) => error is PdmHistoryException pdm ? PdmError(pdm) :
        Translated(error.Message) ??
        (error switch
        {
            System.Runtime.InteropServices.COMException => $"SOLIDWORKS could not complete the operation (0x{error.HResult:X8}).",
            FileNotFoundException { FileName: { Length: > 0 } file } => $"Could not find ‘{Path.GetFileName(file)}’.",
            DirectoryNotFoundException => "The selected file or destination folder could not be found.",
            UnauthorizedAccessException => "Access was denied to the selected file or folder.",
            System.Text.Json.JsonException => Messages["SOLIDWORKS 请求格式无效。"],
            _ when !Han.IsMatch(error.Message) => error.Message,
            _ => $"SOLIDWORKS could not complete the operation (0x{error.HResult:X8}). Check the drawing and try again.",
        });

    private static string PdmError(PdmHistoryException error) => error.MessagePrefix + (error.Code switch
    {
        "PDM_CLIENT_UNAVAILABLE" => "A compatible SOLIDWORKS PDM Professional client was not found.",
        "PDM_NOT_LOGGED_IN" => "Sign in to SOLIDWORKS PDM in the vault view.",
        "PDM_CONNECTION_FAILED" => "Could not connect using the existing SOLIDWORKS PDM session.",
        "PDM_NOT_VAULT_DRAWING" => "Select a .SLDDRW drawing in a configured PDM vault view.",
        "PDM_DRAWING_UNAVAILABLE" => "The drawing is unavailable, or this account cannot read it.",
        "PDM_VERSION_UNAVAILABLE" => "The selected check-in was not found. Refresh the history.",
        "PDM_ACCESS_DENIED" => "PDM denied access. Ask your administrator to check version permissions.",
        "PDM_ADDIN_REFUSED" => "A PDM add-in refused this operation. Check the client message.",
        "PDM_ARCHIVE_CONNECTION" => "Check the PDM archive server connection and sign-in.",
        "PDM_ARCHIVE_TIMEOUT" => "PDM retrieval timed out. Check client add-ins and the archive connection.",
        "PDM_WINDOW_TIMEOUT" => "A PDM window remained open. Check the client message and try again.",
        "PDM_CLIENT_CANCELLED" => "The PDM client cancelled the operation.",
        "PDM_CLIENT_ERROR" => "PDM reported an error. Check the client message and error code.",
        "PDM_COPY_METADATA" => "The archived size is invalid. Refresh history or ask the administrator to check this version.",
        "PDM_COPY_MISSING" => "PDM did not create the drawing copy. Check the client message and retrieve it again.",
        "PDM_COPY_EMPTY" => "PDM returned an empty file. Retrieve it again and check the archive if this persists.",
        "PDM_COPY_SIZE" => "The copy size differs from the archive record. Reading stopped. Retrieve the version again.",
        "PDM_COPY_UNSTABLE" => "The copy is still being written or changing. Try again shortly.",
        "PDM_COPY_ACCESS" => "Access to the local copy was denied. Check the temporary folder permissions.",
        "PDM_COPY_BUSY" => "Another program is using the copy. Try again shortly.",
        "PDM_COPY_IO" => "Could not read the local copy. Check the temporary folder and disk.",
        "PDM_COPY_UNSAFE" => "The copy has a linked, offline or unsupported path. Use a local temporary folder outside synced storage.",
        "PDM_COPY_WRITE" => "Could not create the review copy. Check write access to the temporary folder and free disk space.",
        "PDM_COPY_READONLY" => "Could not keep the review copy read-only. Check file attribute settings in the temporary folder.",
        "PDM_COPY_CHANGED" => "The copy failed SHA-256 verification. Reading stopped. Retrieve the version again.",
        "PDM_BRIDGE_OUTDATED" => "The archive helper is out of date. Reinstall using the complete installer.",
        "PDM_DRAFT_UNAVAILABLE" => "The saved local draft is unavailable for comparison.",
        "PDM_CHANGED_DURING_READ" => "The PDM drawing or version changed. Refresh its history and try again.",
        "PDM_INVALID_SELECTION" => "Choose two different checked-in versions or a saved local draft.",
        "PDM_LOCAL_IO" => "Could not read or manage the temporary drawing copies.",
        _ => "Could not complete the SOLIDWORKS PDM operation.",
    });

    private static string Clause(string text)
    {
        if (Translated(text) is { } known) return known;
        if (text.StartsWith("英制图", StringComparison.Ordinal)) return "Inch drawing. " + Clause(text[3..]);
        if (text.StartsWith("公制图", StringComparison.Ordinal)) return "Metric drawing. " + Clause(text[3..]);
        return WithLabel(text, value => Translated(value) ??
            (Han.IsMatch(value) ? "Check the original drawing annotation." : value));
    }

    private static string WithLabel(string text, Func<string, string> values)
    {
        var numbered = NumberedLabel.Match(text);
        if (numbered.Success)
        {
            string label = numbered.Groups[3].Success ? $"Roughness {numbered.Groups[3].Value}" :
                numbered.Groups[2].Value == "框" ? $"Frame {numbered.Groups[1].Value}" : $"Dimension group {numbered.Groups[1].Value}";
            return $"{label} {values(numbered.Groups[4].Value)}";
        }
        int separator = text.IndexOf(' ');
        if (separator > 0 && MeasurementLabels.TryGetValue(text[..separator], out var name))
            return $"{name} {values(text[(separator + 1)..])}";
        return values(text);
    }

    private static string? Translated(string text)
    {
        if (Messages.TryGetValue(text, out var known)) return known;
        foreach (var (pattern, translation) in DynamicMessages)
        {
            var match = pattern.Match(text);
            if (match.Success) return match.Result(translation);
        }
        return null;
    }
}
