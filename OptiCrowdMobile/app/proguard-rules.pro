# OptiCrowd ProGuard / R8 release rules
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.google.ar.core.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-keep class okhttp3.** { *; }
-keep class org.json.** { *; }
-keep class com.google.mlkit.** { *; }
-keep class androidx.camera.** { *; }
