use std::io::Cursor;

use crate::error::OmrError;
use crate::session::{CachedSession, SessionCache};

pub const MAX_IMAGE_BUFFER_BYTES: usize = 25 * 1024 * 1024; // 25 MB
pub const MAX_IMAGE_DIMENSION: u32 = 12_000;
pub const MAX_IMAGE_PIXELS: u64 = 40_000_000; // 40 MP
pub const NORMALIZE_MAX_WIDTH: u32 = 1_600;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DecodedImage {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct BinarizationResult {
    pub bin: Vec<u8>,
    pub otsu_threshold: u8,
    pub used_adaptive: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct DeskewResult {
    pub bin: Vec<u8>,
    pub rgba: Vec<u8>,
    pub angle_deg: f64,
}

#[derive(Debug, Clone)]
pub struct PreprocessedImage {
    pub session: CachedSession,
    pub normalized_png_data_url: String,
}

#[inline]
pub(crate) fn js_round(v: f64) -> f64 {
    let r = if v >= 0.0 {
        if v.fract() == 0.5 {
            v.ceil()
        } else {
            v.round()
        }
    } else if v.fract() == -0.5 {
        v.ceil()
    } else {
        v.round()
    };
    if r == 0.0 { 0.0 } else { r }
}

fn validate_dimensions(width: u32, height: u32, format_label: &str) -> Result<(), OmrError> {
    if width == 0
        || height == 0
        || width > MAX_IMAGE_DIMENSION
        || height > MAX_IMAGE_DIMENSION
        || (width as u64) * (height as u64) > MAX_IMAGE_PIXELS
    {
        return Err(OmrError::ImageTooLarge(format!(
            "{format_label}-Bildauflösung überschreitet das Sicherheitslimit (max. 40 MP / 12000 px)."
        )));
    }
    Ok(())
}

pub fn assert_safe_png_dimensions(bytes: &[u8]) -> Result<(u32, u32), OmrError> {
    if bytes.len() < 24 || &bytes[12..16] != b"IHDR" {
        return Err(OmrError::InvalidImage(
            "Ungültige PNG-Datei (IHDR-Header fehlt).".to_string(),
        ));
    }
    let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
    validate_dimensions(width, height, "PNG")?;
    Ok((width, height))
}

fn decode_png(bytes: &[u8]) -> Result<DecodedImage, OmrError> {
    assert_safe_png_dimensions(bytes)?;
    let mut decoder = png::Decoder::new(Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut reader = decoder.read_info()?;
    let mut raw = vec![0u8; reader.output_buffer_size()];
    let info = reader.next_frame(&mut raw)?;
    let frame = &raw[..info.buffer_size()];
    let pixel_count = (info.width as usize) * (info.height as usize);
    validate_dimensions(info.width, info.height, "PNG")?;

    let mut rgba = Vec::with_capacity(pixel_count * 4);
    match info.color_type {
        png::ColorType::Rgba => {
            rgba.extend_from_slice(frame);
        }
        png::ColorType::Rgb => {
            for chunk in frame.chunks_exact(3) {
                rgba.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
            }
        }
        png::ColorType::GrayscaleAlpha => {
            for chunk in frame.chunks_exact(2) {
                rgba.extend_from_slice(&[chunk[0], chunk[0], chunk[0], chunk[1]]);
            }
        }
        png::ColorType::Grayscale => {
            for &g in frame {
                rgba.extend_from_slice(&[g, g, g, 255]);
            }
        }
        png::ColorType::Indexed => {
            return Err(OmrError::InvalidImage(
                "Indizierte PNG-Palette konnte nicht zu RGBA expandiert werden.".to_string(),
            ));
        }
    }

    if rgba.len() != pixel_count * 4 {
        return Err(OmrError::InvalidImage(
            "Dekodierte PNG-Pixelgröße stimmt nicht mit den Bildabmessungen überein.".to_string(),
        ));
    }

    Ok(DecodedImage {
        width: info.width,
        height: info.height,
        rgba,
    })
}

fn decode_jpeg(bytes: &[u8]) -> Result<DecodedImage, OmrError> {
    let mut decoder = jpeg_decoder::Decoder::new(Cursor::new(bytes));
    decoder.read_info()?;
    let info = decoder.info().ok_or_else(|| {
        OmrError::InvalidImage("Ungültige JPEG-Datei (Header fehlt).".to_string())
    })?;
    let width = u32::from(info.width);
    let height = u32::from(info.height);
    validate_dimensions(width, height, "JPEG")?;

    let pixels = decoder.decode()?;
    let pixel_count = (width as usize) * (height as usize);
    let mut rgba = Vec::with_capacity(pixel_count * 4);

    match info.pixel_format {
        jpeg_decoder::PixelFormat::RGB24 => {
            for chunk in pixels.chunks_exact(3) {
                rgba.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
            }
        }
        jpeg_decoder::PixelFormat::L8 => {
            for &g in &pixels {
                rgba.extend_from_slice(&[g, g, g, 255]);
            }
        }
        jpeg_decoder::PixelFormat::L16 => {
            for chunk in pixels.chunks_exact(2) {
                let g = chunk[0];
                rgba.extend_from_slice(&[g, g, g, 255]);
            }
        }
        jpeg_decoder::PixelFormat::CMYK32 => {
            for chunk in pixels.chunks_exact(4) {
                let c = chunk[0] as u32;
                let m = chunk[1] as u32;
                let y = chunk[2] as u32;
                let k = chunk[3] as u32;
                let r = ((c * k) / 255) as u8;
                let g = ((m * k) / 255) as u8;
                let b = ((y * k) / 255) as u8;
                rgba.extend_from_slice(&[r, g, b, 255]);
            }
        }
    }

    if rgba.len() != pixel_count * 4 {
        return Err(OmrError::InvalidImage(
            "Dekodierte JPEG-Pixelgröße stimmt nicht mit den Bildabmessungen überein.".to_string(),
        ));
    }

    Ok(DecodedImage {
        width,
        height,
        rgba,
    })
}

pub fn decode_image_buffer(bytes: &[u8], mime_type: &str) -> Result<DecodedImage, OmrError> {
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BUFFER_BYTES {
        return Err(OmrError::ImageTooLarge(
            "Bilddatei ist leer oder überschreitet das Limit von 25 MB.".to_string(),
        ));
    }

    let mime_lower = mime_type.trim().to_ascii_lowercase();
    let is_png = mime_lower == "image/png"
        || (bytes.len() >= 4
            && bytes[0] == 0x89
            && bytes[1] == 0x50
            && bytes[2] == 0x4E
            && bytes[3] == 0x47);
    if is_png {
        return decode_png(bytes);
    }

    let is_jpeg = mime_lower == "image/jpeg"
        || mime_lower == "image/jpg"
        || (bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xD8);
    if is_jpeg {
        return decode_jpeg(bytes);
    }

    Err(OmrError::UnsupportedFormat(format!(
        "Format {mime_type} wird im Offline-Modus nur nach PNG/JPEG-Rasterung unterstützt."
    )))
}

pub fn normalize_resolution_max_width(img: DecodedImage, max_width: u32) -> DecodedImage {
    if img.width <= max_width {
        return img;
    }
    let scale = (max_width as f64) / (img.width as f64);
    let nw = max_width;
    let nh = js_round((img.height as f64) * scale).max(1.0) as u32;

    let src_w = img.width as usize;
    let src_h = img.height as usize;
    let dst_w = nw as usize;
    let dst_h = nh as usize;
    let mut out = vec![0u8; dst_w * dst_h * 4];

    for y in 0..dst_h {
        let sy = ((y as f64) / scale).floor().min((src_h - 1) as f64) as usize;
        for x in 0..dst_w {
            let sx = ((x as f64) / scale).floor().min((src_w - 1) as f64) as usize;
            let si = (sy * src_w + sx) * 4;
            let di = (y * dst_w + x) * 4;
            out[di] = img.rgba[si];
            out[di + 1] = img.rgba[si + 1];
            out[di + 2] = img.rgba[si + 2];
            out[di + 3] = img.rgba[si + 3];
        }
    }

    DecodedImage {
        width: nw,
        height: nh,
        rgba: out,
    }
}

pub fn normalize_resolution(img: DecodedImage) -> DecodedImage {
    normalize_resolution_max_width(img, NORMALIZE_MAX_WIDTH)
}

pub fn to_grayscale_and_adaptive_bin(img: &DecodedImage) -> BinarizationResult {
    let width = img.width as usize;
    let height = img.height as usize;
    let total = width * height;
    let mut gray = vec![0u8; total];
    let mut hist = [0u32; 256];

    for i in 0..total {
        let idx = i * 4;
        let a = (img.rgba[idx + 3] as f64) / 255.0;
        let r = (img.rgba[idx] as f64) * a + 255.0 * (1.0 - a);
        let g = (img.rgba[idx + 1] as f64) * a + 255.0 * (1.0 - a);
        let b = (img.rgba[idx + 2] as f64) * a + 255.0 * (1.0 - a);
        let lum = js_round(0.299 * r + 0.587 * g + 0.114 * b).clamp(0.0, 255.0) as u8;
        gray[i] = lum;
        hist[lum as usize] += 1;
    }

    let mut sum_all = 0.0_f64;
    for (t, &count) in hist.iter().enumerate() {
        sum_all += (t as f64) * (count as f64);
    }

    let mut sum_bg = 0.0_f64;
    let mut weight_bg = 0usize;
    let mut max_var = -1.0_f64;
    let mut otsu = 160u8;
    for (t, &count) in hist.iter().enumerate() {
        weight_bg += count as usize;
        if weight_bg == 0 {
            continue;
        }
        let weight_fg = total - weight_bg;
        if weight_fg == 0 {
            break;
        }
        sum_bg += (t as f64) * (count as f64);
        let mean_bg = sum_bg / (weight_bg as f64);
        let mean_fg = (sum_all - sum_bg) / (weight_fg as f64);
        let diff = mean_bg - mean_fg;
        let between_var = (weight_bg as f64) * (weight_fg as f64) * diff * diff;
        if between_var > max_var {
            max_var = between_var;
            otsu = t as u8;
        }
    }
    let otsu_threshold = otsu.clamp(90, 215);

    let w1 = width + 1;
    let mut integ = vec![0.0_f64; w1 * (height + 1)];
    let mut integ_sq = vec![0.0_f64; w1 * (height + 1)];

    for y in 1..=height {
        let mut row_sum = 0.0_f64;
        let mut row_sq = 0.0_f64;
        let g_off = (y - 1) * width;
        let i_off = y * w1;
        let p_off = (y - 1) * w1;
        for x in 1..=width {
            let v = gray[g_off + x - 1] as f64;
            row_sum += v;
            row_sq += v * v;
            integ[i_off + x] = integ[p_off + x] + row_sum;
            integ_sq[i_off + x] = integ_sq[p_off + x] + row_sq;
        }
    }

    let box_mean = |x0: usize, y0: usize, x1: usize, y1: usize| -> f64 {
        let area = ((x1 - x0) * (y1 - y0)).max(1) as f64;
        let s = integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0]
            + integ[y0 * w1 + x0];
        s / area
    };

    let half_w = width / 2;
    let half_h = height / 2;
    let q_means = [
        box_mean(0, 0, half_w, half_h),
        box_mean(half_w, 0, width, half_h),
        box_mean(0, half_h, half_w, height),
        box_mean(half_w, half_h, width, height),
    ];
    let q_min = q_means.iter().copied().fold(f64::INFINITY, f64::min);
    let q_max = q_means.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    let used_adaptive = (q_max - q_min) > 14.0;

    let mut bin = vec![0u8; total];
    if !used_adaptive {
        for i in 0..total {
            bin[i] = if gray[i] < otsu_threshold { 1 } else { 0 };
        }
        return BinarizationResult {
            bin,
            otsu_threshold,
            used_adaptive,
        };
    }

    let rad = (js_round((width.min(height) as f64) * 0.025) as usize).max(18);
    let k = 0.22_f64;
    let r_range = 128.0_f64;

    for y in 0..height {
        let y0 = y.saturating_sub(rad);
        let y1 = (y + rad + 1).min(height);
        for x in 0..width {
            let x0 = x.saturating_sub(rad);
            let x1 = (x + rad + 1).min(width);
            let area = ((x1 - x0) * (y1 - y0)) as f64;
            let sum = integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0]
                + integ[y0 * w1 + x0];
            let sum_sq = integ_sq[y1 * w1 + x1] - integ_sq[y0 * w1 + x1] - integ_sq[y1 * w1 + x0]
                + integ_sq[y0 * w1 + x0];
            let mean = sum / area;
            let variance = (sum_sq / area - mean * mean).max(0.0);
            let std = variance.sqrt();
            let idx = y * width + x;
            let g_val = gray[idx] as f64;
            if std < 6.0 && g_val > (otsu_threshold as f64) - 20.0 {
                bin[idx] = 0;
            } else {
                let local_thresh = mean * (1.0 + k * (std / r_range - 1.0));
                bin[idx] = if g_val < local_thresh { 1 } else { 0 };
            }
        }
    }

    BinarizationResult {
        bin,
        otsu_threshold,
        used_adaptive,
    }
}

fn estimate_skew_angle(bin: &[u8], width: u32, height: u32) -> f64 {
    let w = width as usize;
    let h = height as usize;
    let step = if width > 900 { 2 } else { 1 };
    let cx = (w as f64) / 2.0;
    let cy = (h as f64) / 2.0;

    let mut best_angle = 0.0_f64;
    let mut best_energy = -1.0_f64;
    let mut proj = vec![0i32; h];

    // Exact 0.25-deg steps from -4.00 to +4.00 inclusive (33 steps)
    for step_idx in 0..=32 {
        let deg = -4.0 + (step_idx as f64) * 0.25;
        let rad = (deg * std::f64::consts::PI) / 180.0;
        let sin_a = rad.sin();
        let cos_a = rad.cos();
        proj.fill(0);

        let mut y = 0usize;
        while y < h {
            let off = y * w;
            let dy = (y as f64) - cy;
            let mut x = 0usize;
            while x < w {
                if bin[off + x] == 1 {
                    let ry = js_round(((x as f64) - cx) * sin_a + dy * cos_a + cy) as isize;
                    if ry >= 0 && (ry as usize) < h {
                        proj[ry as usize] += 1;
                    }
                }
                x += step;
            }
            y += step;
        }

        let mut energy = 0.0_f64;
        for &count in &proj {
            let c = count as f64;
            energy += c * c;
        }
        if energy > best_energy {
            best_energy = energy;
            best_angle = deg;
        }
    }

    best_angle
}

pub fn estimate_and_correct_skew_bin(bin: Vec<u8>, width: u32, height: u32) -> (Vec<u8>, f64) {
    let best_angle = estimate_skew_angle(&bin, width, height);
    if best_angle.abs() < 0.3 {
        return (bin, 0.0);
    }

    let w = width as usize;
    let h = height as usize;
    let cx = (w as f64) / 2.0;
    let cy = (h as f64) / 2.0;
    let mut rotated_bin = vec![0u8; w * h];

    let rad = (-best_angle * std::f64::consts::PI) / 180.0;
    let sin_a = rad.sin();
    let cos_a = rad.cos();

    for y in 0..h {
        let dy = (y as f64) - cy;
        let dst_off = y * w;
        for x in 0..w {
            let dx = (x as f64) - cx;
            let sx = js_round(dx * cos_a - dy * sin_a + cx) as isize;
            let sy = js_round(dx * sin_a + dy * cos_a + cy) as isize;
            if sx >= 0 && (sx as usize) < w && sy >= 0 && (sy as usize) < h {
                rotated_bin[dst_off + x] = bin[(sy as usize) * w + (sx as usize)];
            }
        }
    }

    (rotated_bin, -best_angle)
}

pub fn estimate_and_correct_skew_with_rgba(
    bin: Vec<u8>,
    rgba: Vec<u8>,
    width: u32,
    height: u32,
) -> DeskewResult {
    let best_angle = estimate_skew_angle(&bin, width, height);
    if best_angle.abs() < 0.3 {
        return DeskewResult {
            bin,
            rgba,
            angle_deg: 0.0,
        };
    }

    let w = width as usize;
    let h = height as usize;
    let cx = (w as f64) / 2.0;
    let cy = (h as f64) / 2.0;
    let mut rotated_bin = vec![0u8; w * h];
    let mut rotated_rgba = vec![255u8; w * h * 4];

    let rad = (-best_angle * std::f64::consts::PI) / 180.0;
    let sin_a = rad.sin();
    let cos_a = rad.cos();

    for y in 0..h {
        let dy = (y as f64) - cy;
        let dst_off = y * w;
        for x in 0..w {
            let dx = (x as f64) - cx;
            let sx = js_round(dx * cos_a - dy * sin_a + cx) as isize;
            let sy = js_round(dx * sin_a + dy * cos_a + cy) as isize;
            if sx >= 0 && (sx as usize) < w && sy >= 0 && (sy as usize) < h {
                let src_idx = (sy as usize) * w + (sx as usize);
                rotated_bin[dst_off + x] = bin[src_idx];
                let s4 = src_idx * 4;
                let d4 = (dst_off + x) * 4;
                rotated_rgba[d4] = rgba[s4];
                rotated_rgba[d4 + 1] = rgba[s4 + 1];
                rotated_rgba[d4 + 2] = rgba[s4 + 2];
                rotated_rgba[d4 + 3] = rgba[s4 + 3];
            }
        }
    }

    DeskewResult {
        bin: rotated_bin,
        rgba: rotated_rgba,
        angle_deg: -best_angle,
    }
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[(triple >> 18) & 0x3F] as char);
        out.push(TABLE[(triple >> 12) & 0x3F] as char);
        out.push(if chunk.len() > 1 {
            TABLE[(triple >> 6) & 0x3F] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[triple & 0x3F] as char
        } else {
            '='
        });
    }
    out
}

pub fn encode_rgba_to_png_data_url(
    rgba: &[u8],
    width: u32,
    height: u32,
) -> Result<String, OmrError> {
    let mut png_bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header()?;
        writer.write_image_data(rgba)?;
    }
    Ok(format!(
        "data:image/png;base64,{}",
        encode_base64(&png_bytes)
    ))
}

pub fn format_preprocessing_info(
    width: u32,
    height: u32,
    otsu_threshold: u8,
    used_adaptive: bool,
    angle_deg: f64,
) -> String {
    let method = if used_adaptive {
        "Sauvola-Lokaladaptiv".to_string()
    } else {
        format!("Otsu {otsu_threshold}/255")
    };
    let skew_suffix = if angle_deg != 0.0 {
        format!(" · Entzerrt {angle_deg:.2}°")
    } else {
        String::new()
    };
    format!("{width}×{height} px · {method}{skew_suffix}")
}

pub fn preprocess_image_bytes(
    bytes: &[u8],
    mime_type: &str,
    filename: &str,
    include_png_data_url: bool,
) -> Result<PreprocessedImage, OmrError> {
    let decoded = decode_image_buffer(bytes, mime_type)?;
    let img = normalize_resolution(decoded);
    let width = img.width;
    let height = img.height;

    let bin_res = to_grayscale_and_adaptive_bin(&img);
    let deskew = estimate_and_correct_skew_with_rgba(bin_res.bin, img.rgba, width, height);

    let normalized_png_data_url = if include_png_data_url {
        encode_rgba_to_png_data_url(&deskew.rgba, width, height)?
    } else {
        String::new()
    };

    let preprocessing_info = format_preprocessing_info(
        width,
        height,
        bin_res.otsu_threshold,
        bin_res.used_adaptive,
        deskew.angle_deg,
    );

    let session = CachedSession {
        session_id: SessionCache::next_session_id(),
        filename: filename.to_string(),
        width,
        height,
        bin: deskew.bin,
        otsu_threshold: bin_res.otsu_threshold,
        used_adaptive: bin_res.used_adaptive,
        skew_angle_deg: deskew.angle_deg,
        preprocessing_info,
    };

    Ok(PreprocessedImage {
        session,
        normalized_png_data_url,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_synthetic_png(width: u32, height: u32, draw: impl Fn(u32, u32) -> [u8; 4]) -> Vec<u8> {
        let mut rgba = Vec::with_capacity((width * height * 4) as usize);
        for y in 0..height {
            for x in 0..width {
                rgba.extend_from_slice(&draw(x, y));
            }
        }
        let mut out = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut out, width, height);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().expect("png header");
            writer.write_image_data(&rgba).expect("png data");
        }
        out
    }

    #[test]
    fn rejects_empty_and_oversized_buffers() {
        assert!(matches!(
            decode_image_buffer(&[], "image/png"),
            Err(OmrError::ImageTooLarge(_))
        ));
        let too_big = vec![0u8; MAX_IMAGE_BUFFER_BYTES + 1];
        assert!(matches!(
            decode_image_buffer(&too_big, "image/png"),
            Err(OmrError::ImageTooLarge(_))
        ));
    }

    #[test]
    fn rejects_oversized_png_ihdr_dimensions() {
        let mut header = vec![0u8; 32];
        header[0..8].copy_from_slice(b"\x89PNG\r\n\x1a\n");
        header[12..16].copy_from_slice(b"IHDR");
        header[16..20].copy_from_slice(&(12_500u32).to_be_bytes());
        header[20..24].copy_from_slice(&(100u32).to_be_bytes());
        assert!(matches!(
            decode_image_buffer(&header, "image/png"),
            Err(OmrError::ImageTooLarge(_))
        ));

        // 7000 x 7000 = 49 MP > 40 MP limit
        header[16..20].copy_from_slice(&(7_000u32).to_be_bytes());
        header[20..24].copy_from_slice(&(7_000u32).to_be_bytes());
        assert!(matches!(
            decode_image_buffer(&header, "image/png"),
            Err(OmrError::ImageTooLarge(_))
        ));
    }

    #[test]
    fn rejects_unsupported_format() {
        let err = decode_image_buffer(b"RIFF....WEBP", "image/webp").unwrap_err();
        assert!(matches!(err, OmrError::UnsupportedFormat(_)));
    }

    #[test]
    fn downscales_wide_images_to_1600_width() {
        let png = make_synthetic_png(2400, 1200, |x, y| {
            if y % 20 == 0 && x >= 100 && x <= 2300 {
                [17, 24, 39, 255]
            } else {
                [255, 255, 255, 255]
            }
        });
        let res = preprocess_image_bytes(&png, "image/png", "wide.png", false).unwrap();
        assert_eq!(res.session.width, 1600);
        assert_eq!(res.session.height, 800);
        assert!(!res.session.used_adaptive);
        assert!(res.normalized_png_data_url.is_empty());
        assert!(res.session.bin.iter().any(|&b| b == 1));
    }

    #[test]
    fn triggers_sauvola_on_uneven_quadrant_lighting() {
        let png = make_synthetic_png(200, 200, |x, y| {
            // Left half dark shadow background (200), right half bright (255) -> spread > 14
            let bg = if x < 100 { 200 } else { 255 };
            if (y == 60 || y == 72 || y == 84 || y == 96 || y == 108) && x >= 20 && x <= 180 {
                [20, 20, 20, 255]
            } else {
                [bg, bg, bg, 255]
            }
        });
        let res = preprocess_image_bytes(&png, "image/png", "shadow.png", true).unwrap();
        assert!(res.session.used_adaptive);
        assert!(res
            .normalized_png_data_url
            .starts_with("data:image/png;base64,"));
        assert!(res.session.bin[60 * 200 + 50] == 1);
        assert!(res.session.bin[60 * 200 + 150] == 1);
        assert!(res.session.bin[10 * 200 + 10] == 0);
    }

    #[test]
    fn estimates_and_corrects_skew_on_tilted_staff_lines() {
        let angle_rad = (1.5_f64 * std::f64::consts::PI) / 180.0;
        let slope = angle_rad.tan();
        let png = make_synthetic_png(400, 200, |x, y| {
            let mut is_line = false;
            for base_y in [60.0, 72.0, 84.0, 96.0, 108.0] {
                let ly = base_y + ((x as f64) - 200.0) * slope;
                if ((y as f64) - ly).abs() <= 0.9 && x >= 30 && x <= 370 {
                    is_line = true;
                    break;
                }
            }
            if is_line {
                [15, 15, 15, 255]
            } else {
                [255, 255, 255, 255]
            }
        });
        let res = preprocess_image_bytes(&png, "image/png", "tilted.png", false).unwrap();
        assert!(
            res.session.skew_angle_deg.abs() >= 1.0,
            "expected detected skew >= 1 deg, got {}",
            res.session.skew_angle_deg
        );
    }

    #[test]
    fn js_round_matches_v8_positive_tie_breaking() {
        assert_eq!(js_round(2.5), 3.0);
        assert_eq!(js_round(3.5), 4.0);
        assert_eq!(js_round(-0.5), -0.0);
        assert_eq!(js_round(-1.5), -1.0);
        assert_eq!(js_round(0.49999999999999994), 0.0);
    }
}
