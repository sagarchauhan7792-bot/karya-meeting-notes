# Android 1.8 beta

Target Android 35, minimum Android 10, ARM64. Use Linux or WSL, Java 21, Android SDK platform 35, build-tools 35.0.0, zip, Eclipse ECJ 3.38.0. Set ANDROID_HOME and ECJ_JAR, then run bash apps/android/build.sh. Without signing environment variables it builds an unsigned aligned.apk. See the final lines of build.sh for the two external signing inputs. A different certificate cannot update the original installation. Back up recordings before changes.

The source checkout includes Java sources and embedded HTML/JS. Restore the version-matched Kotlin and Sherpa JARs, model assets and prebuilt ARM64 runtime libraries from the original portable archive using the instructions in README.md. See assets/NOTICES.txt. Third-party native runtime sources and private signing materials are outside the package. The signed Android beta is delivered separately.

## Site origin

The Java source keeps the placeholder https://karya.example.invalid. build.sh substitutes KARYA_ORIGIN into a temporary copy of the sources before compiling, for example `KARYA_ORIGIN=https://<authorized-sites-origin> bash apps/android/build.sh`. Use https://host[:port] without a path or trailing slash. The build stops if KARYA_ORIGIN is unset or contains .invalid. For test builds only, set KARYA_ALLOW_PLACEHOLDER=1; sign-in, sync and cloud transcription will not work in that APK. Never commit a real origin.

The APK packages libonnxruntime, libsherpa-onnx-jni and the ggml, llama and karya-cli libraries from lib/arm64-v8a. libsherpa-onnx-c-api.so and libsherpa-onnx-cxx-api.so are restored with the other dependencies but are not packaged because the Java code loads only the JNI library. Add them to build.sh if a future runtime needs them.
