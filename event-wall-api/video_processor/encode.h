#pragma once
extern "C" {
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libswscale/swscale.h>
#include <libswresample/swresample.h>
#include <libavutil/opt.h>
#include <libavutil/audio_fifo.h>
}

#include <string>

void encode_output(AVFormatContext *format_ctx, int video_idx, const std::string& outdir, int crf, int max_w, int duration_s, bool audio, int thread_count = 0, AVCodecID codec_id = AV_CODEC_ID_HEVC, int sws_flags = SWS_LANCZOS);
SwsContext* open_scaler(AVCodecParameters* in_params, int out_w, int out_h, int sws_flags = SWS_LANCZOS);
AVCodecContext* open_encoder(int width, int height, int crf, int thread_count = 0, AVCodecID codec_id = AV_CODEC_ID_HEVC);
AVCodecContext* open_decoder(const AVFormatContext *format_ctx, int stream_idx, int thread_count = 0);
AVFormatContext* open_output_file(const std::string &out_path, const AVCodecContext *video_enc_ctx, const AVCodecContext *audio_enc_ctx = nullptr);
void flush_encoder(AVCodecContext* enc_ctx, AVFormatContext* out_ctx, AVPacket* out_packet);
