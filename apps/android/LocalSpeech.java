package in.karya.sagar;
import android.content.Context;
import android.media.*;
import com.k2fsa.sherpa.onnx.*;
import java.io.*;
import java.nio.*;
import java.util.*;

final class LocalSpeech {
    private final OfflineRecognizer engine;
    private final float[] samples=new float[16000*20];
    private final StringBuilder text=new StringBuilder();
    private int n, silence, phase, voiced;
    private long position;
    interface Progress {void update(int percent);}
    private final Progress progress;
    private long duration;
    LocalSpeech(Context context,String language,Progress p){
        progress=p;
        OfflineRecognizerConfig cfg=new OfflineRecognizerConfig();
        OfflineModelConfig model=cfg.getModelConfig();
        model.setTokens("base-tokens.txt");
        model.setModelType("whisper");
        model.setNumThreads(3);
        OfflineWhisperModelConfig w=model.getWhisper();
        w.setEncoder("base-encoder.int8.onnx");
        w.setDecoder("base-decoder.int8.onnx");
        w.setLanguage("hi".equals(language)||"en".equals(language)?language:"");
        engine=new OfflineRecognizer(context.getAssets(),cfg);
    }
    private void flush(){
        if(voiced>160){
            OfflineStream stream=engine.createStream();
            try{
                stream.acceptWaveform(Arrays.copyOf(samples,Math.max(n,16000)),16000);
                engine.decode(stream);
                String line=engine.getResult(stream).getText().trim();
                if(!line.isEmpty())text.append(String.format(Locale.US,"[%02d:%02d] ",position/960000,(position/16000)%60)).append(line).append('\n');
            }finally{stream.release();}
        }
        position+=n;
        if(duration>0)progress.update((int)Math.min(99,position*6250L/duration));
        silence=voiced=n=0;
    }
    private void pcm(ByteBuffer b,MediaFormat fmt)throws IOException{
        int rate=fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE),channels=fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
        int encoding=fmt.getInteger(MediaFormat.KEY_PCM_ENCODING,AudioFormat.ENCODING_PCM_16BIT);
        boolean fp=encoding==AudioFormat.ENCODING_PCM_FLOAT;
        if(rate<1000||channels<1||(!fp&&encoding!=AudioFormat.ENCODING_PCM_16BIT))throw new IOException();
        b.order(ByteOrder.nativeOrder());
        while(b.remaining()>=channels*(fp?4:2)){
            float v=0;
            for(int i=0;i<channels;i++)v+=fp?b.getFloat():b.getShort()/32768f;
            v/=channels;
            phase+=16000;
            while(phase>=rate){
                phase-=rate;
                samples[n++]=v;
                if(Math.abs(v)>.004f){silence=0;voiced++;}else silence++;
                if(n==samples.length||(n>=16000*13&&silence>=3200))flush();
            }
        }
    }
    String read(File f)throws Exception{
        MediaExtractor ex=new MediaExtractor();
        MediaCodec decoder=null;
        try{
            ex.setDataSource(f.getAbsolutePath());
            for(int i=0;i<ex.getTrackCount();i++){
                MediaFormat format=ex.getTrackFormat(i);
                String mime=format.getString(MediaFormat.KEY_MIME);
                if(mime==null||!mime.startsWith("audio/"))continue;
                duration=format.getLong(MediaFormat.KEY_DURATION,0);
                ex.selectTrack(i);
                if("audio/raw".equals(mime)){
                    ByteBuffer raw=ByteBuffer.allocateDirect(2097152);
                    for(;;){
                        raw.clear();
                        int size=ex.readSampleData(raw,0);
                        if(size<0)break;
                        raw.position(0);raw.limit(size);pcm(raw,format);
                        if(!ex.advance())break;
                    }
                }else{
                    decoder=MediaCodec.createDecoderByType(mime);
                    decoder.configure(format,null,null,0);
                    decoder.start();
                    MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
                    boolean end=false;
                    int waits=0;
                    for(;;){
                        if(++waits>1000)throw new IOException();
                        int in=end?-1:decoder.dequeueInputBuffer(10000);
                        if(in>=0){
                            int size=ex.readSampleData(decoder.getInputBuffer(in),0);
                            end=size<0;
                            decoder.queueInputBuffer(in,0,Math.max(0,size),end?0:ex.getSampleTime(),end?MediaCodec.BUFFER_FLAG_END_OF_STREAM:0);
                            if(!end)ex.advance();
                            waits=0;
                        }
                        int out=decoder.dequeueOutputBuffer(info,10000);
                        if(out>=0){
                            waits=0;
                            try{
                                if(info.size>0&&(info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)==0){
                                    ByteBuffer b=decoder.getOutputBuffer(out);
                                    b.limit(info.offset+info.size);b.position(info.offset);
                                    pcm(b,decoder.getOutputFormat(out));
                                }
                            }finally{decoder.releaseOutputBuffer(out,false);}
                            if((info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0)break;
                        }
                    }
                }
                flush();
                return text.toString().trim();
            }
            throw new IOException();
        }finally{
            if(decoder!=null)decoder.release();
            ex.release();
            engine.release();
        }
    }
}
