# Android 1.8 beta

Target Android 35, minimum Android 10, ARM64. Use Linux or WSL, Java 21, Android SDK platform 35, build-tools 35.0.0, zip, Eclipse ECJ 3.38.0. Set ANDROID_HOME and ECJ_JAR, then run bash apps/android/build.sh. Without signing environment variables it builds an unsigned aligned.apk. See the final lines of build.sh for the two external signing inputs. A different certificate cannot update the original installation. Back up recordings before changes.

The source checkout includes Java sources and embedded HTML/JS. Restore the version-matched Kotlin and Sherpa JARs, model assets and prebuilt ARM64 runtime libraries from the original portable archive using the instructions in README.md. See assets/NOTICES.txt. Third-party native runtime sources and private signing materials are outside the package. The signed Android beta is delivered separately.
