const TARGET_SAMPLE_RATE = 16000;
const WAV_CHANNELS = 1;
const WAV_BITS_PER_SAMPLE = 16;
const WAV_BYTES_PER_SAMPLE = WAV_BITS_PER_SAMPLE / 8;
const WAV_HEADER_BYTES = 44;
const WAV_FMT_CHUNK_BYTES = 16;
const WAV_FORMAT_PCM = 1;
const RIFF_SIZE_OVERHEAD_BYTES = 8;
const UINT16_BYTES = 2;
const UINT32_BYTES = 4;
const PCM_NEGATIVE_SCALE = 0x8000;
const PCM_POSITIVE_SCALE = 0x7fff;

export type WavRecording = {
    durationSeconds: number;
    file: File;
};

// 后端只接收 WAV，录制结果统一转成 16kHz 单声道 PCM。
export async function convertRecordingToWav(blob: Blob, fileName: string): Promise<WavRecording> {
    const decodeContext = new AudioContext();

    try {
        const decoded = await decodeContext.decodeAudioData(await blob.arrayBuffer());
        const frameCount = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
        const offlineContext = new OfflineAudioContext(WAV_CHANNELS, frameCount, TARGET_SAMPLE_RATE);
        const source = offlineContext.createBufferSource();

        source.buffer = decoded;
        source.connect(offlineContext.destination);
        source.start();
        const rendered = await offlineContext.startRendering();

        return {
            durationSeconds: decoded.duration,
            file: new File([encodePcmWav(rendered)], fileName, { type: "audio/wav" }),
        };
    } finally {
        await decodeContext.close();
    }
}

// 手动选择文件时用媒体元数据读取真实时长，读不到就拒绝。
export function readAudioFileDuration(file: File): Promise<number> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const audio = new Audio();
        let settled = false;

        const cleanup = () => {
            URL.revokeObjectURL(url);
            audio.removeAttribute("src");
            audio.load();
        };
        const finish = (duration: number | undefined) => {
            if (settled) {
                return;
            }
            settled = true;
            cleanup();
            if (duration !== undefined && Number.isFinite(duration) && duration > 0) {
                resolve(duration);
                return;
            }
            reject(new Error("无法读取音频时长。"));
        };

        audio.preload = "metadata";
        audio.addEventListener("loadedmetadata", () => finish(audio.duration), { once: true });
        audio.addEventListener("error", () => finish(undefined), { once: true });
        audio.src = url;
    });
}

// RIFF 头固定 44 字节，PCM 数据按小端有符号 16 位写入。
function encodePcmWav(buffer: AudioBuffer): ArrayBuffer {
    const samples = buffer.getChannelData(0);
    const dataSize = samples.length * WAV_BYTES_PER_SAMPLE;
    const bytes = new ArrayBuffer(WAV_HEADER_BYTES + dataSize);
    const view = new DataView(bytes);
    let cursor = 0;

    cursor = writeAscii(view, cursor, "RIFF");
    view.setUint32(cursor, WAV_HEADER_BYTES - RIFF_SIZE_OVERHEAD_BYTES + dataSize, true);
    cursor += UINT32_BYTES;

    cursor = writeAscii(view, cursor, "WAVE");
    cursor = writeAscii(view, cursor, "fmt ");
    view.setUint32(cursor, WAV_FMT_CHUNK_BYTES, true);
    cursor += UINT32_BYTES;

    view.setUint16(cursor, WAV_FORMAT_PCM, true);
    cursor += UINT16_BYTES;
    view.setUint16(cursor, WAV_CHANNELS, true);
    cursor += UINT16_BYTES;

    view.setUint32(cursor, TARGET_SAMPLE_RATE, true);
    cursor += UINT32_BYTES;
    view.setUint32(cursor, TARGET_SAMPLE_RATE * WAV_CHANNELS * WAV_BYTES_PER_SAMPLE, true);
    cursor += UINT32_BYTES;

    view.setUint16(cursor, WAV_CHANNELS * WAV_BYTES_PER_SAMPLE, true);
    cursor += UINT16_BYTES;
    view.setUint16(cursor, WAV_BITS_PER_SAMPLE, true);
    cursor += UINT16_BYTES;

    cursor = writeAscii(view, cursor, "data");
    view.setUint32(cursor, dataSize, true);
    cursor += UINT32_BYTES;

    for (const sample of samples) {
        const clamped = Math.max(-1, Math.min(1, sample));

        view.setInt16(
            cursor,
            Math.round(clamped < 0 ? clamped * PCM_NEGATIVE_SCALE : clamped * PCM_POSITIVE_SCALE),
            true,
        );
        cursor += WAV_BYTES_PER_SAMPLE;
    }

    return bytes;
}

function writeAscii(view: DataView, offset: number, value: string): number {
    for (let index = 0; index < value.length; index += 1) {
        view.setUint8(offset + index, value.charCodeAt(index));
    }

    return offset + value.length;
}
