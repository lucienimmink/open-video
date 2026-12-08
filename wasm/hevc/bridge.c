// Bridge between JavaScript and FFmpeg's HEVC decoder, compiled to
// WebAssembly by build.sh. Decoded frames are packed into one contiguous
// 8-bit I420 buffer (10/12-bit input is reduced to 8 bits), ready to wrap in a
// VideoFrame on the JavaScript side.
#include <emscripten.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include "libavcodec/avcodec.h"
#include "libavutil/mem.h"

typedef struct {
  AVCodecContext *codec;
  AVPacket *packet;
  AVFrame *frame;
  uint8_t *output;
  size_t output_size;
  int width;
  int height;
} Decoder;

EMSCRIPTEN_KEEPALIVE
Decoder *init_decoder(const uint8_t *extradata, int extradata_size) {
  const AVCodec *codec = avcodec_find_decoder(AV_CODEC_ID_HEVC);
  if (!codec) return NULL;
  Decoder *d = calloc(1, sizeof(Decoder));
  if (!d) return NULL;
  d->codec = avcodec_alloc_context3(codec);
  d->packet = av_packet_alloc();
  d->frame = av_frame_alloc();
  if (!d->codec || !d->packet || !d->frame) goto fail;

  // hvcC from MP4/MKV. Without it (MPEG-TS), packets are Annex B.
  if (extradata_size > 0) {
    d->codec->extradata = av_mallocz(extradata_size + AV_INPUT_BUFFER_PADDING_SIZE);
    if (!d->codec->extradata) goto fail;
    memcpy(d->codec->extradata, extradata, extradata_size);
    d->codec->extradata_size = extradata_size;
  }
  // Timestamps are passed in microseconds.
  d->codec->pkt_timebase = (AVRational){1, 1000000};
  if (avcodec_open2(d->codec, codec, NULL) < 0) goto fail;
  return d;

fail:
  avcodec_free_context(&d->codec);
  av_packet_free(&d->packet);
  av_frame_free(&d->frame);
  free(d);
  return NULL;
}

EMSCRIPTEN_KEEPALIVE
uint8_t *configure_packet(Decoder *d, int size) {
  if (av_new_packet(d->packet, size) < 0) return NULL;
  return d->packet->data;
}

EMSCRIPTEN_KEEPALIVE
int send_packet(Decoder *d, double pts, double duration) {
  d->packet->pts = (int64_t)pts;
  d->packet->duration = (int64_t)duration;
  int ret = avcodec_send_packet(d->codec, d->packet);
  av_packet_unref(d->packet);
  return ret;
}

EMSCRIPTEN_KEEPALIVE
int send_flush(Decoder *d) {
  return avcodec_send_packet(d->codec, NULL);
}

static void copy_plane_8(uint8_t *dst, const uint8_t *src, int linesize,
                         int width, int height) {
  for (int y = 0; y < height; y++) {
    memcpy(dst + (size_t)y * width, src + (size_t)y * linesize, width);
  }
}

static void copy_plane_high(uint8_t *dst, const uint8_t *src, int linesize,
                            int width, int height, int shift) {
  for (int y = 0; y < height; y++) {
    const uint16_t *row = (const uint16_t *)(src + (size_t)y * linesize);
    uint8_t *out = dst + (size_t)y * width;
    for (int x = 0; x < width; x++) out[x] = row[x] >> shift;
  }
}

// Returns 1 when a frame is ready in the output buffer, 0 when the decoder
// needs more input, and a negative error code otherwise.
EMSCRIPTEN_KEEPALIVE
int receive_frame(Decoder *d) {
  int ret = avcodec_receive_frame(d->codec, d->frame);
  if (ret == AVERROR(EAGAIN) || ret == AVERROR_EOF) return 0;
  if (ret < 0) return ret;

  AVFrame *f = d->frame;
  int shift;
  switch (f->format) {
    case AV_PIX_FMT_YUV420P:
    case AV_PIX_FMT_YUVJ420P: shift = 0; break;
    case AV_PIX_FMT_YUV420P10LE: shift = 2; break;
    case AV_PIX_FMT_YUV420P12LE: shift = 4; break;
    default: return AVERROR_PATCHWELCOME; // 4:2:2 / 4:4:4 not supported
  }

  int w = f->width, h = f->height;
  int cw = (w + 1) / 2, ch = (h + 1) / 2;
  size_t size = (size_t)w * h + 2 * (size_t)cw * ch;
  if (size > d->output_size) {
    free(d->output);
    d->output = malloc(size);
    if (!d->output) {
      d->output_size = 0;
      return AVERROR(ENOMEM);
    }
    d->output_size = size;
  }
  d->width = w;
  d->height = h;

  uint8_t *y = d->output, *u = y + (size_t)w * h, *v = u + (size_t)cw * ch;
  if (shift == 0) {
    copy_plane_8(y, f->data[0], f->linesize[0], w, h);
    copy_plane_8(u, f->data[1], f->linesize[1], cw, ch);
    copy_plane_8(v, f->data[2], f->linesize[2], cw, ch);
  } else {
    copy_plane_high(y, f->data[0], f->linesize[0], w, h, shift);
    copy_plane_high(u, f->data[1], f->linesize[1], cw, ch, shift);
    copy_plane_high(v, f->data[2], f->linesize[2], cw, ch, shift);
  }
  return 1;
}

EMSCRIPTEN_KEEPALIVE uint8_t *get_output(Decoder *d) { return d->output; }
EMSCRIPTEN_KEEPALIVE int get_output_size(Decoder *d) {
  int cw = (d->width + 1) / 2, ch = (d->height + 1) / 2;
  return d->width * d->height + 2 * cw * ch;
}
EMSCRIPTEN_KEEPALIVE int get_width(Decoder *d) { return d->width; }
EMSCRIPTEN_KEEPALIVE int get_height(Decoder *d) { return d->height; }
EMSCRIPTEN_KEEPALIVE double get_pts(Decoder *d) {
  int64_t pts = d->frame->pts != AV_NOPTS_VALUE ? d->frame->pts
                                                : d->frame->best_effort_timestamp;
  return (double)pts;
}
EMSCRIPTEN_KEEPALIVE double get_duration(Decoder *d) {
  return (double)d->frame->duration;
}
EMSCRIPTEN_KEEPALIVE int get_matrix(Decoder *d) { return d->frame->colorspace; }
EMSCRIPTEN_KEEPALIVE int get_full_range(Decoder *d) {
  return d->frame->color_range == AVCOL_RANGE_JPEG;
}

EMSCRIPTEN_KEEPALIVE
void reset_decoder(Decoder *d) { avcodec_flush_buffers(d->codec); }

EMSCRIPTEN_KEEPALIVE
void close_decoder(Decoder *d) {
  avcodec_free_context(&d->codec);
  av_packet_free(&d->packet);
  av_frame_free(&d->frame);
  free(d->output);
  free(d);
}
