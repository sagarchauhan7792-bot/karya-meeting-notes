package in.karya.sagar;
import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

class KeyStoreHelper {
    private static final String ALIAS = "KaryaSpeech";
    private final SharedPreferences prefs;
    KeyStoreHelper(Context context) {prefs=context.getSharedPreferences("speech",Context.MODE_PRIVATE);}
    boolean configured(){return prefs.contains("key");}
    private KeyStore store() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        return ks;
    }
    void remove() throws Exception{
        prefs.edit().clear().commit();
        store().deleteEntry(ALIAS);
    }
    void save(String key) throws Exception{
        KeyStore ks=store();
        SecretKey secret=(SecretKey)ks.getKey(ALIAS,null);
        if(secret==null){
            KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
            secret=gen.generateKey();
        }
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,secret);
        byte[] data=cipher.doFinal(key.getBytes("UTF-8"));
        if(!prefs.edit().putString("key",Base64.encodeToString(data,Base64.NO_WRAP))
            .putString("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)).commit())throw new java.io.IOException();
    }
    String get() throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,store().getKey(ALIAS,null),new GCMParameterSpec(128,Base64.decode(prefs.getString("iv",""),0)));
        return new String(cipher.doFinal(Base64.decode(prefs.getString("key",""),0)),"UTF-8");
    }
}
