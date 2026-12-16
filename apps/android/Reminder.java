package in.karya.sagar;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import java.util.Calendar;
import java.util.Locale;

public class Reminder extends BroadcastReceiver {
    static void schedule(Context context) {
        SharedPreferences prefs=context.getSharedPreferences("agenda",Context.MODE_PRIVATE);
        AlarmManager alarms=context.getSystemService(AlarmManager.class);
        PendingIntent alarm=PendingIntent.getBroadcast(context,23,new Intent(context,Reminder.class),PendingIntent.FLAG_IMMUTABLE);
        alarms.cancel(alarm);
        if(!prefs.getBoolean("enabled",false))return;
        Calendar next=Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY,9);
        next.set(Calendar.MINUTE,0);
        next.set(Calendar.SECOND,0);
        if(next.getTimeInMillis()<=System.currentTimeMillis())next.add(Calendar.DAY_OF_MONTH,1);
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next.getTimeInMillis(),alarm);
    }

    public void onReceive(Context context,Intent intent) {
        schedule(context);
        if(intent.getAction()!=null)return; // boot, timezone change or app update: reschedule only
        SharedPreferences prefs=context.getSharedPreferences("agenda",Context.MODE_PRIVATE);
        if(!prefs.getBoolean("enabled",false))return;
        if(Build.VERSION.SDK_INT>=33 && context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
        String today=String.format(Locale.US,"%tF",Calendar.getInstance());
        int count=0;
        for(String date:prefs.getString("dates","").split(",")){
            if(!date.isEmpty()&&date.compareTo(today)<=0)count++;
        }
        if(count==0)return;
        NotificationManager nm=context.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("agenda","Daily follow-ups",NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open=PendingIntent.getActivity(context,35,new Intent(context,MainActivity.class).setAction("agenda"),PendingIntent.FLAG_IMMUTABLE);
        nm.notify(35,new Notification.Builder(context,"agenda").setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Karya · Daily follow-ups").setContentText(count+" due or overdue. Tap to review.")
            .setContentIntent(open).setAutoCancel(true).build());
    }
}
