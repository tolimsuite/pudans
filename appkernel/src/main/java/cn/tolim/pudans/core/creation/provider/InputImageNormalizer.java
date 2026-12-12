package cn.tolim.pudans.core.creation.provider;

import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;

final class InputImageNormalizer {

    private static final int MIN_SIDE = 256;

    private static final int MAX_SIDE = 5760;

    private InputImageNormalizer() {}

    static NormalizedImage normalize(String contentType, byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            return new NormalizedImage(contentType, bytes);
        }
        var original = new NormalizedImage(contentType, bytes);
        try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            if (input == null) {
                return original;
            }
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                return original;
            }
            var reader = readers.next();
            try {
                reader.setInput(input, true, true);
                var width = reader.getWidth(0);
                var height = reader.getHeight(0);
                if (insideBounds(width, height)) {
                    return original;
                }
                var target = targetSize(width, height);
                if (target == null) {
                    return original;
                }
                var source = reader.read(0, readParam(reader, target.scale()));
                if (source == null) {
                    return original;
                }
                var encoded = encodePng(resize(source, target.width(), target.height()));
                return encoded == null ? original : new NormalizedImage("image/png", encoded);
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException error) {
            return original;
        }
    }

    private static boolean insideBounds(int width, int height) {
        return width >= MIN_SIDE && height >= MIN_SIDE && width <= MAX_SIDE && height <= MAX_SIDE;
    }

    private static TargetSize targetSize(int width, int height) {
        if (width <= 0 || height <= 0) {
            return null;
        }
        var lowerScale = MIN_SIDE / (double) Math.min(width, height);
        var upperScale = MAX_SIDE / (double) Math.max(width, height);
        if (lowerScale > upperScale) {
            return null;
        }
        var scale = Math.min(Math.max(1.0, lowerScale), upperScale);
        if (scale == 1.0) {
            return null;
        }
        return new TargetSize(
                clamp((int) Math.round(width * scale)),
                clamp((int) Math.round(height * scale)),
                scale);
    }

    private static int clamp(int value) {
        return Math.max(MIN_SIDE, Math.min(MAX_SIDE, value));
    }

    private static ImageReadParam readParam(ImageReader reader, double scale) {
        var param = reader.getDefaultReadParam();
        if (scale < 1.0) {
            var subsampling = Math.max(1, (int) Math.floor(1.0 / scale));
            param.setSourceSubsampling(subsampling, subsampling, 0, 0);
        }
        return param;
    }

    private static BufferedImage resize(BufferedImage source, int width, int height) {
        var target = new BufferedImage(
                width,
                height,
                source.getColorModel().hasAlpha() ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        var graphics = target.createGraphics();
        try {
            graphics.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.setRenderingHint(
                    RenderingHints.KEY_ALPHA_INTERPOLATION,
                    RenderingHints.VALUE_ALPHA_INTERPOLATION_QUALITY);
            graphics.setRenderingHint(
                    RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            graphics.drawImage(source, 0, 0, width, height, null);
        } finally {
            graphics.dispose();
        }
        return target;
    }

    private static byte[] encodePng(BufferedImage image) {
        try (var output = new ByteArrayOutputStream()) {
            return ImageIO.write(image, "png", output) ? output.toByteArray() : null;
        } catch (IOException error) {
            return null;
        }
    }

    record NormalizedImage(String contentType, byte[] bytes) {}

    private record TargetSize(int width, int height, double scale) {}
}
