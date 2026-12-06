// Config plugin: add a release signing config that reads the upload
// keystore from Gradle project properties (MYAPP_UPLOAD_*), so CI can build
// a properly signed standalone release APK.
//
// Without this, Expo's generated android/app/build.gradle signs the release
// build with the debug keystore — installable, but not a real release
// signature (and the dApp Store would reject it).
//
// The properties are passed by CI as -P flags; when they are absent (local
// prebuild, debug builds) the release build falls back to the debug
// signing config, so nothing breaks for local development.
const { withAppBuildGradle } = require('@expo/config-plugins')

const DEBUG_BLOCK_ANCHOR = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }`

const RELEASE_SIGNING_CONFIG = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            if (project.hasProperty('MYAPP_UPLOAD_STORE_FILE')) {
                storeFile file(MYAPP_UPLOAD_STORE_FILE)
                storePassword MYAPP_UPLOAD_STORE_PASSWORD
                keyAlias MYAPP_UPLOAD_KEY_ALIAS
                keyPassword MYAPP_UPLOAD_KEY_PASSWORD
            }
        }
    }`

function withReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes(DEBUG_BLOCK_ANCHOR)) {
      throw new Error(
        '[with-release-signing] Could not find the debug signingConfigs block in android/app/build.gradle — refusing to guess.',
      )
    }
    config.modResults.contents = config.modResults.contents.replace(DEBUG_BLOCK_ANCHOR, RELEASE_SIGNING_CONFIG)

    const releaseSigningAnchor = '            signingConfig signingConfigs.debug\n'
    const idx = config.modResults.contents.lastIndexOf(releaseSigningAnchor)
    if (idx === -1) {
      throw new Error('[with-release-signing] Could not find the release signingConfig line in android/app/build.gradle.')
    }
    config.modResults.contents =
      config.modResults.contents.slice(0, idx) +
      "            signingConfig project.hasProperty('MYAPP_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug\n" +
      config.modResults.contents.slice(idx + releaseSigningAnchor.length)

    return config
  })
}

module.exports = withReleaseSigning
