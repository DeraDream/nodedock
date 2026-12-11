package expo.modules.cookiebridge

import android.webkit.CookieManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CookieBridgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CookieBridge")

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
