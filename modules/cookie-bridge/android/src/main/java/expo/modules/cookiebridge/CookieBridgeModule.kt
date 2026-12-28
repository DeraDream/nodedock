package expo.modules.cookiebridge

import android.webkit.CookieManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CookieBridgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CookieBridge")

    AsyncFunction("inspectCacheDirectory") { promise: Promise ->
      val cacheDir = appContext.cacheDirectory
      Thread {
          try {
            val patterns = listOf("sdimagecache", "com.hackemist", "image_manager_disk_cache", "expo-image", "expoimage", "fresco")
            val prefixes = listOf("exponentasset-", "exponentexperiencedata", "com.apple.")
            val extensions = listOf(".ttf", ".otf", ".woff", ".woff2")
            fun size(file: java.io.File): Long {
              val parent = file.parentFile ?: return 0
              if (file.canonicalFile != java.io.File(parent.canonicalFile, file.name)) return 0
              if (!file.isDirectory) return file.length()
              return file.listFiles()?.sumOf { size(it) } ?: 0
            }
            val entries = cacheDir.listFiles()
            if (entries == null) {
              promise.resolve(null)
            } else {
              var image = 0L
              var other = 0L
              for (entry in entries) {
                val name = entry.name.lowercase(java.util.Locale.ROOT)
                if (prefixes.any { name.startsWith(it) } || extensions.any { name.endsWith(it) }) continue
                val bytes = size(entry)
                if (patterns.any { name.contains(it) }) image += bytes else other += bytes
              }
              promise.resolve(mapOf("imageCacheBytes" to image, "otherCacheBytes" to other))
            }
          } catch (_: Throwable) {
            promise.resolve(null)
          }
      }.start()
    }

    AsyncFunction("syncWebViewCookiesToNative") { _: String, promise: Promise ->
      try {
        CookieManager.getInstance().flush()
        promise.resolve(1)
      } catch (_: Throwable) {
        promise.resolve(0)
      }
    }

    AsyncFunction("syncNativeCookiesToWebView") { _: String, promise: Promise ->
      try {
        CookieManager.getInstance().flush()
        promise.resolve(1)
      } catch (_: Throwable) {
        promise.resolve(0)
      }
    }

    AsyncFunction("getCookieHeader") { domain: String, promise: Promise ->
      try {
        val manager = CookieManager.getInstance()
        manager.flush()
        val url = if (domain.startsWith("http")) domain else "https://www.${domain.trimStart('.')}"
        val cookie = manager.getCookie(url) ?: ""
        promise.resolve(cookie)
      } catch (_: Throwable) {
        promise.resolve("")
      }
    }

    AsyncFunction("clearCookies") { _: String, promise: Promise ->
      try {
        val manager = CookieManager.getInstance()
        manager.removeAllCookies {
          manager.flush()
          promise.resolve(true)
        }
      } catch (_: Throwable) {
        promise.resolve(false)
      }
    }
  }
}
