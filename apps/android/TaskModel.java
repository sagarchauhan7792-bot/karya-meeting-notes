package in.karya.sagar;
import android.content.Context;
import java.io.*;
import java.net.*;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.concurrent.TimeUnit;
import java.util.Locale;
import java.util.function.Consumer;

final class TaskModel {
    static final long SIZE=1117320736L;
    static final String HASH="6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e";
    static final String URL_MODEL="https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf";
    final Context context;
    final File model,part;
    TaskModel(Context c){
        context=c;
        model=new File(c.getFilesDir(),"qwen-1.5b-q4.gguf");
        part=new File(c.getFilesDir(),"qwen.partial");
    }
    boolean ready(){return model.length()==SIZE;}
    void install(Consumer<String> report)throws Exception{
        if(ready())return;
        if(part.length()>SIZE)part.delete();
        long start=part.length();
        if(part.getParentFile().getUsableSpace()<SIZE-start+64000000L)throw new IOException("Free 1.3 GB and try again.");
        byte[] buffer=new byte[131072];
        if(start<SIZE){
            URL url=new URL(URL_MODEL);
            for(int hop=0;hop<7;hop++){
                if(!url.getProtocol().equals("https"))throw new IOException();
                HttpURLConnection http=(HttpURLConnection)url.openConnection();
                try{
                    http.setInstanceFollowRedirects(false);
                    http.setConnectTimeout(30000);
                    http.setReadTimeout(60000);
                    http.setRequestProperty("Accept-Encoding","identity");
                    if(start>0)http.setRequestProperty("Range","bytes="+start+"-");
                    int code=http.getResponseCode();
                    if(code>=300&&code<400){url=new URL(url,http.getHeaderField("Location"));continue;}
                    if(code==200)start=0;
                    else if(code!=206||!String.valueOf(http.getHeaderField("Content-Range")).startsWith("bytes "+start+"-"))throw new IOException("Download failed ("+code+"). Retry on Wi-Fi.");
                    int last=-1;
                    try(InputStream input=http.getInputStream();FileOutputStream output=new FileOutputStream(part,start>0)){
                        int n;
                        while((n=input.read(buffer))!=-1){
                            start+=n;
                            if(start>SIZE)throw new IOException();
                            output.write(buffer,0,n);
                            int percent=(int)(100*start/SIZE);
                            if(percent!=last){report.accept("Downloading Qwen · "+percent+"%");last=percent;}
                        }
                    }
                    break;
                }finally{http.disconnect();}
            }
        }
        if(part.length()!=SIZE)throw new IOException("Download interrupted. Tap Download to resume.");
        report.accept("Verifying model…");
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(part)){
            int n;
            while((n=in.read(buffer))!=-1)digest.update(buffer,0,n);
        }
        StringBuilder hex=new StringBuilder();
        for(byte b:digest.digest())hex.append(String.format(Locale.ROOT,"%02x",b&255));
        if(!HASH.equals(hex.toString())){part.delete();throw new IOException("Model verification failed. Retry the download.");}
        if(!part.renameTo(model))throw new IOException();
    }
    String run(String prompt)throws Exception{
        if(!ready()||prompt.length()>12000)throw new IOException();
        File dir=new File(context.getApplicationInfo().nativeLibraryDir);
        File input=File.createTempFile("task",".txt",context.getCacheDir());
        File output=File.createTempFile("reply",".txt",context.getCacheDir());
        File grammar=new File(context.getCacheDir(),"tasks.gbnf");
        Process proc=null;
        try{
            try(InputStream in=context.getAssets().open("tasks.gbnf");FileOutputStream out=new FileOutputStream(grammar)){
                byte[] b=new byte[4096];int n;
                while((n=in.read(b))!=-1)out.write(b,0,n);
            }
            Files.write(input.toPath(),prompt.getBytes("UTF-8"));
            ProcessBuilder pb=new ProcessBuilder(new File(dir,"libkarya-cli.so").getPath(),"-m",model.getPath(),"-t","4","-c","4096","-n","850","--temp","0","--no-warmup","--no-conversation","--no-display-prompt","--grammar-file",grammar.getPath(),"-f",input.getPath());
            pb.directory(dir);
            pb.environment().put("LD_LIBRARY_PATH",dir.getPath());
            pb.redirectOutput(output);
            pb.redirectError(new File("/dev/null"));
            proc=pb.start();
            proc.getOutputStream().close();
            if(!proc.waitFor(240,TimeUnit.SECONDS)||proc.exitValue()!=0||output.length()>160000)throw new IOException();
            return new String(Files.readAllBytes(output.toPath()),"UTF-8").trim();
        }finally{
            if(proc!=null&&proc.isAlive())proc.destroyForcibly();
            input.delete();output.delete();
        }
    }
}
