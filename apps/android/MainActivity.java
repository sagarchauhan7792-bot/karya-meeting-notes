package in.karya.sagar;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import android.view.*;
import android.provider.MediaStore;
import android.util.Base64;
import android.widget.Toast;
import java.io.*;

public class MainActivity extends Activity {
    private static final String HOST="appassets.androidplatform.net";
    private WebView web;
    private final java.util.Queue<Uri> incoming=new java.util.concurrent.ConcurrentLinkedQueue<>();
    private void captureShare(Intent intent){
        String action=intent.getAction();
        java.util.Set<Uri> unique=new java.util.LinkedHashSet<>();
        if(Intent.ACTION_VIEW.equals(action)){
            unique.add(intent.getData());
        }else if(Intent.ACTION_SEND.equals(action)||Intent.ACTION_SEND_MULTIPLE.equals(action)){
            ClipData clips=intent.getClipData();
            if(clips!=null)for(int i=0;i<clips.getItemCount();i++)unique.add(clips.getItemAt(i).getUri());
            if(Intent.ACTION_SEND_MULTIPLE.equals(action)){
                java.util.ArrayList<Uri> streams=intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if(streams!=null)unique.addAll(streams);
            }else{
                Object stream=intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if(stream instanceof Uri)unique.add((Uri)stream);
            }
        }
        for(Object item:unique){
            if(item instanceof Uri&&"content".equals(((Uri)item).getScheme()))incoming.add((Uri)item);
        }
    }
    private ValueCallback<Uri[]> selected;
    private File pending, staging, result;
    private KeyStoreHelper keys;
    private volatile OutputStream upload;
    private Uri download;
    private OutputStream output;
    private void toast(String message) {runOnUiThread(()->Toast.makeText(this,message,Toast.LENGTH_LONG).show());}
    public void onCreate(Bundle saved) {
        super.onCreate(saved);         showAgenda="agenda".equals(getIntent().getAction());
        pending=new File(getFilesDir(),"pending.m4a");
        keys=new KeyStoreHelper(this);
        staging=new File(getCacheDir(),"transcription-input");
        result=new File(getCacheDir(),"transcription-output");
        captureShare(getIntent());
        web=new WebView(this);
        setContentView(web);
        web.setOnApplyWindowInsetsListener((view,insets)->{
            view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();
                if(r.isForMainFrame() && "https".equals(u.getScheme()) && "calendar.google.com".equals(u.getHost()))
                    try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception e){toast("Open Calendar in a browser.");}
                return true;
            }
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri url=r.getUrl();
                if("api.elevenlabs.io".equals(url.getHost()) && !r.isForMainFrame())return null;
                if(HOST.equals(url.getHost()))try{
                    String name=url.getLastPathSegment();
                    if("shared-audio".equals(name)&&!incoming.isEmpty()){
                        Uri uri=incoming.peek();
                        String type=getContentResolver().getType(uri);
                        if(type!=null && type.matches("(audio|video)/[a-zA-Z0-9.+_-]+"))
                            return new WebResourceResponse(type,null,getContentResolver().openInputStream(uri));
                    }
                    if("result.json".equals(name))return new WebResourceResponse("application/json","UTF-8",new FileInputStream(result));
                    if("pending.m4a".equals(name))return new WebResourceResponse("audio/mp4",null,new FileInputStream(pending));
                    if("index.html".equals(name)||name.matches("(app|transfer|scribe|mobile|work|actions|auto|inbox|intelligence|relay)[.]js"))
                        return new WebResourceResponse(name.endsWith("html")?"text/html":"application/javascript","UTF-8",getAssets().open(name));
                }catch(Exception ignored){}
                return new WebResourceResponse("text/plain","utf-8",null);
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(selected!=null)selected.onReceiveValue(null);
                selected=cb;
                try{
                    Intent picker=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                    if(params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE){
                        picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
                        
                    }
                    startActivityForResult(picker,7);
                }
                catch(Exception e){selected=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        web.addJavascriptInterface(new Device(),"Device");
        web.loadUrl("https://"+HOST+"/index.html");
    }
    protected void onActivityResult(int code,int status,Intent intent){
        super.onActivityResult(code,status,intent);
        if(code==7&&selected!=null){
            Uri uri=status==RESULT_OK&&intent!=null?intent.getData():null;
            java.util.Set<Uri> files=new java.util.LinkedHashSet<>();
            if(uri!=null&&"content".equals(uri.getScheme()))files.add(uri);
            if(status==RESULT_OK&&intent!=null&&intent.getClipData()!=null){
                ClipData clips=intent.getClipData();
                for(int i=0;i<clips.getItemCount();i++){
                    Uri f=clips.getItemAt(i).getUri();
                    if(f!=null&&"content".equals(f.getScheme()))files.add(f);
                }
            }
            selected.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));
            selected=null;
        }
    }
    public void onRequestPermissionsResult(int code,String[] perms,int[] results){
        super.onRequestPermissionsResult(code,perms,results);
        if(code==17){setReminder(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED);return;}         if(code==8&&results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED) control("start");
        else Recorder.error="Enable microphone permission in Android settings.";
    }
    void control(String action){
        try{
            Intent i=new Intent(this,Recorder.class).setAction(action);
            if(action.equals("start"))startForegroundService(i);
            else startService(i);
        }catch(Exception e){Recorder.error="Keep Karya open when starting a recording.";}
    }
    public void onBackPressed(){web.evaluateJavascript("if(p.open){if(!active)closePop()}else if(page!='Home')go('Home');else Device.minimize()",null);}
    private volatile boolean showAgenda;
    protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        captureShare(intent);
        showAgenda="agenda".equals(intent.getAction());
    }
    private void setReminder(boolean enable){
        getSharedPreferences("agenda",MODE_PRIVATE).edit().putBoolean("enabled",enable).apply();
        Reminder.schedule(this);
        toast(enable?"Morning reminders enabled":"Morning reminders off");
        web.evaluateJavascript("if(page==='More')render()",null);
    }
    public class Device {
        private static final String SITE="https://karya.example.invalid";
        private final java.util.concurrent.atomic.AtomicBoolean syncing=new java.util.concurrent.atomic.AtomicBoolean();
        @JavascriptInterface public boolean relay(final String id,final String body){
            if(id==null||!id.matches("[0-9a-f-]{36}")||body==null||body.length()>4000000||!syncing.compareAndSet(false,true))return false;
            new Thread(()->{
                int status=0;
                String response="";
                javax.net.ssl.HttpsURLConnection c=null;
                try{
                    String endpoint=SITE+"/api/sync";
                    String cookie=CookieManager.getInstance().getCookie(endpoint);
                    if(cookie==null||cookie.isEmpty()){status=401;return;}
                    byte[] bytes=body.getBytes("UTF-8");
                    if(bytes.length>4000000){status=413;return;}
                    c=(javax.net.ssl.HttpsURLConnection)new java.net.URL(endpoint).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(20000);c.setReadTimeout(45000);
                    c.setDoOutput(true);c.setRequestMethod("POST");
                    c.setRequestProperty("Origin",SITE);
                    c.setRequestProperty("Cookie",cookie);
                    c.setRequestProperty("Content-Type","application/json");
                    c.setFixedLengthStreamingMode(bytes.length);
                    try(OutputStream out=c.getOutputStream()){out.write(bytes);}
                    status=c.getResponseCode();
                    if(status>=300&&status<400||status==200&&(c.getContentType()==null||!c.getContentType().contains("application/json")))status=401;
                    if(status==200)try(InputStream in=c.getInputStream();ByteArrayOutputStream buf=new ByteArrayOutputStream()){
                        byte[] part=new byte[16384];int n;
                        while((n=in.read(part))!=-1){if(buf.size()+n>4100000){status=413;return;}buf.write(part,0,n);}
                        response=Base64.encodeToString(buf.toByteArray(),Base64.NO_WRAP);
                    }
                }catch(Exception e){status=0;}
                finally{
                    if(c!=null)c.disconnect();syncing.set(false);
                    final String js="window.relayResult && window.relayResult('"+id+"',"+status+",'"+response+"')";
                    runOnUiThread(()->web.evaluateJavascript(js,null));
                }
            }).start();
            return true;
        }
        @JavascriptInterface public void connectKarya(){
            runOnUiThread(()->{
                android.app.Dialog dialog=new android.app.Dialog(MainActivity.this,android.R.style.Theme_Material_Light_NoActionBar);
                WebView login=new WebView(MainActivity.this);
                login.getSettings().setJavaScriptEnabled(true);
                login.getSettings().setDomStorageEnabled(true);
                login.getSettings().setAllowFileAccess(false);
                login.getSettings().setAllowContentAccess(false);
                dialog.setContentView(login);
                final boolean[] ok={false};
                dialog.setOnDismissListener(d->{
                    CookieManager.getInstance().flush();
                    login.destroy();
                    web.evaluateJavascript("window.connectionDone && window.connectionDone("+ok[0]+")",null);
                });
                login.setWebViewClient(new WebViewClient(){
                    public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){return !"https".equals(req.getUrl().getScheme());}
                    public void onPageFinished(WebView v,String u){
                        if(u!=null&&u.split("[?#]")[0].equals(SITE+"/connect")&&"Karya connected".equals(v.getTitle())){
                            ok[0]=true;
                            dialog.dismiss();
                        }
                    }
                });
                dialog.show();
                login.loadUrl(SITE+"/connect");
            });
        }
        @JavascriptInterface public void backend(String ext,boolean auto){
            if(upload==null||!ext.matches("[a-zA-Z0-9]{1,6}")){cancelUpload();reply(415);return;}
            new Thread(()->{
                int status=0;
                javax.net.ssl.HttpsURLConnection c=null;
                try{
                    upload.close();
                    if(staging.length()>95000000){status=413;return;}
                    String endpoint=SITE+"/api/scribe?ext="+ext+"&lang="+(auto?"auto":"hi");
                    String cookie=CookieManager.getInstance().getCookie(endpoint);
                    if(cookie==null||cookie.isEmpty()){status=401;return;}
                    c=(javax.net.ssl.HttpsURLConnection)new java.net.URL(endpoint).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(30000);
                    c.setReadTimeout(600000);
                    c.setDoOutput(true);
                    c.setRequestMethod("POST");
                    c.setRequestProperty("Origin",SITE);
                    c.setRequestProperty("Cookie",cookie);
                    c.setRequestProperty("Content-Type","application/octet-stream");
                    c.setFixedLengthStreamingMode(staging.length());
                    byte[] buf=new byte[65536];int n;
                    try(OutputStream out=c.getOutputStream();InputStream in=new FileInputStream(staging)){
                        while((n=in.read(buf))!=-1)out.write(buf,0,n);
                    }
                    status=c.getResponseCode();
                    if(status>=300&&status<400||status==200&&(c.getContentType()==null||!c.getContentType().contains("application/json")))status=401;
                    if(status==200)try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(result)){
                        while((n=in.read(buf))!=-1)out.write(buf,0,n);
                    }
                }catch(Exception e){status=0;}
                finally{if(c!=null)c.disconnect();cancelUpload();reply(status);}
            }).start();
        }
        private final TaskModel llm=new TaskModel(MainActivity.this);
        private final java.util.concurrent.atomic.AtomicBoolean busy=new java.util.concurrent.atomic.AtomicBoolean();
        @JavascriptInterface public boolean llmReady(){return llm.ready();}
        @JavascriptInterface public boolean llmRequest(String prompt){
            if(!busy.compareAndSet(false,true))return false;
            runOnUiThread(()->web.setKeepScreenOn(true));
            new Thread(()->{
                String data="",err="";
                try{
                    if(prompt.isEmpty())llm.install(msg->runOnUiThread(()->web.evaluateJavascript("window.modelProgress && window.modelProgress("+org.json.JSONObject.quote(msg)+")",null)));
                    else data=llm.run(prompt);
                }catch(Exception|LinkageError e){
                    err=prompt.isEmpty()?"Model download failed. Check Wi-Fi and free space, then resume.":"Local LLM failed. Saved with basic detection.";
                    if(prompt.isEmpty()&&e.getMessage()!=null&&e.getMessage().matches("^(Free |Model verification|Download ).*")&&e.getMessage().length()<100)err=e.getMessage();
                }finally{
                    final String js="window.modelReply && window.modelReply("+org.json.JSONObject.quote(data)+","+org.json.JSONObject.quote(err)+")";
                    busy.set(false);
                    runOnUiThread(()->{web.setKeepScreenOn(false);web.evaluateJavascript(js,null);});
                }
            }).start();
            return true;
        }
        @JavascriptInterface public int sharedCount(){return incoming.size();}
        @JavascriptInterface public String sharedName(){
            Uri uri=incoming.peek();
            if(uri!=null)try(android.database.Cursor c=getContentResolver().query(uri,new String[]{"_display_name"},null,null,null)){
                if(c!=null&&c.moveToFirst())return c.getString(0);
            }catch(Exception ignored){}
            return "";
        }
        @JavascriptInterface public boolean hasSharedAudio(){return !incoming.isEmpty();}
        @JavascriptInterface public void clearSharedAudio(){incoming.poll();}
        @JavascriptInterface public void whatsapp(String text){
            runOnUiThread(()->{
                Intent share=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text);
                try{startActivity(share.setPackage("com.whatsapp"));}
                catch(ActivityNotFoundException e){startActivity(Intent.createChooser(share.setPackage(null),"Share follow-up"));}
            });
        }
        @JavascriptInterface public void openMeet(){
            runOnUiThread(()->startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://karya.example.invalid/"))));
        }
        @JavascriptInterface public boolean reminders(){
            return getSharedPreferences("agenda",MODE_PRIVATE).getBoolean("enabled",false);
        }
        @JavascriptInterface public void dates(String list){
            if(list.matches("[0-9,-]*"))getSharedPreferences("agenda",MODE_PRIVATE).edit().putString("dates",list).apply();
        }
        @JavascriptInterface public void toggleReminder(){
            runOnUiThread(()->{
                if(!reminders()&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},17);
                }else setReminder(!reminders());
            });
        }
        @JavascriptInterface public boolean checkAgenda(){
            boolean value=showAgenda;
            showAgenda=false;
            return value;
        }

        @JavascriptInterface public boolean hasKey(){return keys.configured();}
        @JavascriptInterface public void keySettings(){
            runOnUiThread(()->{
                android.widget.EditText field=new android.widget.EditText(MainActivity.this);
                field.setInputType(129);
                field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
                field.setHint("Paste Speech to Text key");
                AlertDialog dialog=new AlertDialog.Builder(MainActivity.this).setTitle("ElevenLabs")
                    .setMessage(keys.configured()?"Key saved on this phone. Save a replacement to send new recordings and imports to ElevenLabs using credits, or remove it.":"Save on this phone with Android Keystore. New recordings and imports will be sent to ElevenLabs when you finish. Credits apply. Only record with permission.")
                    .setView(field).setPositiveButton("Save & enable",(d,w)->{
                        try{
                            String key=field.getText().toString().trim();
                            if(key.length()<12){toast("Enter a valid key.");return;}
                            keys.save(key);
                            web.evaluateJavascript("enableAuto()",null);
                        }catch(Exception e){toast("Unable to save key.");}
                    }).setNeutralButton("Remove",(d,w)->{
                        try{keys.remove();web.evaluateJavascript("disableAuto()",null);toast("Key removed");}catch(Exception e){toast("Could not remove key");}
                    }).setNegativeButton("Cancel",null).create();
                dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                dialog.show();
            });
        }
        @JavascriptInterface public boolean startUpload(){
            if(upload!=null)return false;
            try{upload=new FileOutputStream(staging);return true;}catch(Exception e){return false;}
        }
        @JavascriptInterface public boolean sendPart(String data){
            try{upload.write(Base64.decode(data,0));return true;}catch(Exception e){return false;}
        }
        @JavascriptInterface public void cancelUpload(){
            try{if(upload!=null)upload.close();}catch(Exception ignored){}
            staging.delete();
            upload=null;
        }
        @JavascriptInterface public void offline(String language){
            runOnUiThread(()->web.setKeepScreenOn(true));
            new Thread(()->{
                int code=462;
                try{
                    upload.close();
                    LocalSpeech speech=new LocalSpeech(MainActivity.this,language,
                        n->runOnUiThread(()->web.evaluateJavascript("window.localProgress && window.localProgress("+n+")",null)));
                    code=460;
                    String text=speech.read(staging);
                    if(text.isEmpty())code=461;
                    else {
                        code=463;
                        try(OutputStream out=new FileOutputStream(result)){
                            out.write(new org.json.JSONObject().put("text",text).toString().getBytes("UTF-8"));
                        }
                        code=200;
                    }
                }catch(Exception|LinkageError e){}catch(OutOfMemoryError e){code=462;}
                finally{
                    cancelUpload();
                    runOnUiThread(()->web.setKeepScreenOn(false));
                    reply(code);
                }
            }).start();
        }
        @JavascriptInterface public void submit(String ext){
            if(upload==null||!ext.matches("[a-zA-Z0-9]{1,6}")){cancelUpload();reply(400);return;}
            new Thread(()->{
                int status=0;
                javax.net.ssl.HttpsURLConnection connection=null;
                try{
                    upload.close();
                    String boundary="Karya"+java.util.UUID.randomUUID().toString();
                    connection=(javax.net.ssl.HttpsURLConnection)new java.net.URL("https://api.elevenlabs.io/v1/speech-to-text").openConnection();
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(30000);
                    connection.setReadTimeout(600000);
                    connection.setDoOutput(true);
                    connection.setRequestMethod("POST");
                    connection.setRequestProperty("xi-api-key",keys.get());
                    connection.setRequestProperty("Content-Type","multipart/form-data; boundary="+boundary);
                    String prefix="--"+boundary+"\r\nContent-Disposition: form-data; name=\"";
                    String header=prefix+"model_id\"\r\n\r\nscribe_v2\r\n"+prefix+"diarize\"\r\n\r\ntrue\r\n"+prefix+"timestamps_granularity\"\r\n\r\nword\r\n"+prefix+"file\"; filename=\"meeting."+ext+"\"\r\nContent-Type: application/octet-stream\r\n\r\n";
                    String tail="\r\n--"+boundary+"--\r\n";
                    connection.setFixedLengthStreamingMode(staging.length()+header.length()+tail.length());
                    byte[] buffer=new byte[65536];
                    int n;
                    try(OutputStream out=connection.getOutputStream();InputStream in=new FileInputStream(staging)){
                        out.write(header.getBytes("UTF-8"));
                        while((n=in.read(buffer))!=-1)out.write(buffer,0,n);
                        out.write(tail.getBytes("UTF-8"));
                    }
                    status=connection.getResponseCode();
                    if(status==200)try(InputStream in=connection.getInputStream();OutputStream out=new FileOutputStream(result)){
                        while((n=in.read(buffer))!=-1)out.write(buffer,0,n);
                    }
                }catch(Exception e){status=0;}
                finally{if(connection!=null)connection.disconnect();cancelUpload();reply(status);}
            }).start();
        }
        private void reply(int status){runOnUiThread(()->web.evaluateJavascript("window.scribeReply("+status+")",null));}
        @JavascriptInterface public void clearResult(){result.delete();}

        @JavascriptInterface public void minimize(){runOnUiThread(()->moveTaskToBack(true));}
        @JavascriptInterface public String status(){
            if(!Recorder.error.isEmpty()){String error=Recorder.error;Recorder.error="";return error;}
            return Recorder.state.equals("idle")&&pending.exists()?"ready":Recorder.state;
        }
        @JavascriptInterface public void saved(){if(Recorder.state.equals("idle"))pending.delete();}
        @JavascriptInterface public void command(String action){
            if(!action.matches("start|stop|pause|resume"))return;
            runOnUiThread(()->{
                if("start".equals(action)&&checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){
                    requestPermissions(Build.VERSION.SDK_INT>=33?new String[]{android.Manifest.permission.RECORD_AUDIO,android.Manifest.permission.POST_NOTIFICATIONS}:new String[]{android.Manifest.permission.RECORD_AUDIO},8);
                }else control(action);
            });
        }
        @JavascriptInterface public boolean begin(String name){
            if(output!=null)return false;
            try{
                ContentValues values=new ContentValues();
                values.put("_display_name",name.replaceAll("[^a-zA-Z0-9._ -]","_"));
                values.put("mime_type",name.endsWith(".m4a")?"audio/mp4":"application/octet-stream");
                values.put("is_pending",1);
                download=getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
                output=getContentResolver().openOutputStream(download);
                return output!=null;
            }catch(Exception e){return false;}
        }
        @JavascriptInterface public boolean append(String data){
            try{output.write(Base64.decode(data,Base64.DEFAULT));return true;}catch(Exception e){return false;}
        }
        @JavascriptInterface public void end(boolean ok){
            try{
                output.close();
                if(ok){
                    ContentValues values=new ContentValues();
                    values.put("is_pending",0);
                    getContentResolver().update(download,values,null,null);
                    toast("Saved in Downloads");
                }else getContentResolver().delete(download,null,null);
            }catch(Exception e){toast("Could not finish saving.");}
            finally{output=null;download=null;}
        }
    }
}
