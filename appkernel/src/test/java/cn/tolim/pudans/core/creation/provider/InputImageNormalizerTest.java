package cn.tolim.pudans.core.creation.provider;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

class InputImageNormalizerTest {

    @Test
    void upscalesAnImageBelowTheProviderMinimum() throws Exception {
        var bytes = png(216, 384);

        var normalized = InputImageNormalizer.normalize("image/png", bytes);

        assertThat(normalized.contentType()).isEqualTo("image/png");
        var image = ImageIO.read(new ByteArrayInputStream(normalized.bytes()));
        assertThat(image.getWidth()).isEqualTo(256);
        assertThat(image.getHeight()).isEqualTo(455);
    }

    @Test
    void keepsAnImageInsideTheProviderBoundsUnchanged() throws Exception {
        var bytes = png(300, 500);

        var normalized = InputImageNormalizer.normalize("image/png", bytes);

        assertThat(normalized.contentType()).isEqualTo("image/png");
        assertThat(normalized.bytes()).isSameAs(bytes);
    }

    @Test
    void downsizesAnImageAboveTheProviderMaximum() throws Exception {
        var bytes = png(6000, 600);

        var normalized = InputImageNormalizer.normalize("image/png", bytes);

        var image = ImageIO.read(new ByteArrayInputStream(normalized.bytes()));
        assertThat(image.getWidth()).isEqualTo(5760);
        assertThat(image.getHeight()).isEqualTo(576);
    }

    @Test
    void keepsUnreadableBytesUnchangedForTheProviderToValidate() {
        var bytes = "not-an-image".getBytes(StandardCharsets.UTF_8);

        var normalized = InputImageNormalizer.normalize("image/jpeg", bytes);

        assertThat(normalized.contentType()).isEqualTo("image/jpeg");
        assertThat(normalized.bytes()).isSameAs(bytes);
    }

    private static byte[] png(int width, int height) throws Exception {
        var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        try (var output = new ByteArrayOutputStream()) {
            ImageIO.write(image, "png", output);
            return output.toByteArray();
        }
    }

}
