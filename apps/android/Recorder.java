package in.karya.sagar;
import android.app.*;
import android.content.Intent;
import android.media.MediaRecorder;
import android.os.IBinder;
import java.io.File;

public class Recorder extends Service {
    static volatile String state = "idle";
    static volatile String error = "";
    private MediaRecorder recorder;
    public IBinder onBind(Intent i) { return null; }

    public int onStartCommand(Intent i, int flags, int id) {
        String action = i.getAction();
        try {
            if ("start".equals(action) && recorder == null) {
                NotificationManager nm = getSystemService(NotificationManager.class);
                nm.createNotificationChannel(new NotificationChannel("audio","Meeting recording", NotificationManager.IMPORTANCE_LOW));
                PendingIntent open = PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
                PendingIntent stop = PendingIntent.getService(this,1,new Intent(this,Recorder.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
                try {
                    startForeground(10,new Notification.Builder(this,"audio").setSmallIcon(android.R.drawable.ic_btn_speak_now)
                        .setContentTitle("Karya · Meeting recorder").setContentText("Tap to see recording controls")
                        .setContentIntent(open).setOngoing(true).addAction(android.R.drawable.ic_media_pause,"Finish",stop).build());
                } catch(Exception failure) { error="Keep Karya open when starting a recording."; stopSelf(); return START_NOT_STICKY; }
                File path = new File(getFilesDir(),"pending.m4a");
                if(path.exists()) { stopSelf(); return START_NOT_STICKY; }
                error = "";
                state="starting";
                recorder = new MediaRecorder();
                recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
                recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
                recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
                recorder.setAudioSamplingRate(44100);
                recorder.setAudioEncodingBitRate(96000);
                recorder.setOutputFile(path);
                recorder.prepare();
                recorder.start();
                state="recording";
            } else if(recorder == null) stopSelf();
            else if ("stop".equals(action)) finishAudio();
            else if ("pause".equals(action) && state.equals("recording")) { recorder.pause(); state="paused"; }
            else if ("resume".equals(action) && state.equals("paused")) { recorder.resume(); state="recording"; }
        } catch(Exception failure) {
            boolean starting=state.equals("starting");
            finishAudio();
            if(starting){ new File(getFilesDir(),"pending.m4a").delete(); error="Could not start recording. Check microphone access and available storage."; }
            else if(error.isEmpty()) error="Check microphone access and available storage.";
        }
        return START_NOT_STICKY;
    }
    private void finishAudio() {
        if(recorder!=null) {
            try {recorder.stop();}
            catch(RuntimeException failure) {
                new File(getFilesDir(),"pending.m4a").delete();
                error="Recording failed. Check microphone access and record for at least two seconds.";
            }
            recorder.release();
            recorder=null;
        }
        state="idle";
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }
    public void onDestroy(){ if(recorder!=null)finishAudio(); super.onDestroy(); }
}
