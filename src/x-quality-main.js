(function installNetworkInterceptor() {
  "use strict";

  const qualityCore = globalThis.__xVideo2xHqQualityCore_v1__;
  if (
    !qualityCore ||
    typeof qualityCore.isTargetPlaylistUrl !== "function" ||
    typeof qualityCore.rewriteMasterPlaylist !== "function"
  ) {
    return;
  }

  const installationMarker = Symbol.for("x-video-2x-hq.network-interceptor");
  if (globalThis[installationMarker]) {
    return;
  }

  try {
    Object.defineProperty(globalThis, installationMarker, {
      value: true,
      enumerable: false,
      writable: false,
      configurable: false
    });
  } catch {
    globalThis[installationMarker] = true;
  }

  function installXmlHttpRequestInterceptor() {
    if (
      typeof XMLHttpRequest !== "function" ||
      typeof XMLHttpRequest.prototype.open !== "function"
    ) {
      return;
    }

    const originalOpen = XMLHttpRequest.prototype.open;
    const activeHandlers = new WeakMap();
    const overriddenResponses = new WeakSet();

    XMLHttpRequest.prototype.open = function open(method, url) {
      const xhr = this;
      const previousHandler = activeHandlers.get(xhr);
      if (previousHandler) {
        xhr.removeEventListener("readystatechange", previousHandler);
        activeHandlers.delete(xhr);
      }

      if (overriddenResponses.has(xhr)) {
        try {
          delete xhr.responseText;
          delete xhr.response;
        } catch {
          // The next native open still receives the original call.
        }
        overriddenResponses.delete(xhr);
      }

      const returnValue = Reflect.apply(originalOpen, xhr, arguments);
      if (!qualityCore.isTargetPlaylistUrl(url)) {
        return returnValue;
      }

      const handleReadyStateChange = function handleReadyStateChange() {
        if (xhr.readyState !== 4) {
          return;
        }

        xhr.removeEventListener("readystatechange", handleReadyStateChange);
        activeHandlers.delete(xhr);

        try {
          if (xhr.responseType !== "" && xhr.responseType !== "text") {
            return;
          }

          const originalText = xhr.responseText;
          if (typeof originalText !== "string") {
            return;
          }

          const rewrittenText = qualityCore.rewriteMasterPlaylist(originalText);
          if (rewrittenText === originalText) {
            return;
          }

          Object.defineProperties(xhr, {
            responseText: {
              value: rewrittenText,
              enumerable: true,
              configurable: true
            },
            response: {
              value: rewrittenText,
              enumerable: true,
              configurable: true
            }
          });
          overriddenResponses.add(xhr);
        } catch {
          // Any interception failure falls back to the native response.
        }
      };

      activeHandlers.set(xhr, handleReadyStateChange);
      xhr.addEventListener("readystatechange", handleReadyStateChange);
      return returnValue;
    };
  }

  function installFetchInterceptor() {
    if (typeof window.fetch !== "function") {
      return;
    }

    const originalFetch = window.fetch;

    function getRequestUrl(input) {
      try {
        if (typeof input === "string") {
          return input;
        }
        if (typeof URL === "function" && input instanceof URL) {
          return input.href;
        }
        if (typeof Request === "function" && input instanceof Request) {
          return input.url;
        }
        return input && typeof input.url === "string" ? input.url : "";
      } catch {
        return "";
      }
    }

    window.fetch = function fetch(input) {
      const requestUrl = getRequestUrl(input);
      const fetchResult = Reflect.apply(originalFetch, this, arguments);

      return Promise.resolve(fetchResult).then(async (response) => {
        try {
          if (!response || !response.ok) {
            return response;
          }

          const responseUrl =
            typeof response.url === "string" && response.url
              ? response.url
              : requestUrl;
          if (!qualityCore.isTargetPlaylistUrl(responseUrl)) {
            return response;
          }

          const originalText = await response.clone().text();
          const rewrittenText = qualityCore.rewriteMasterPlaylist(originalText);
          if (rewrittenText === originalText) {
            return response;
          }

          return new Response(rewrittenText, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers
          });
        } catch {
          return response;
        }
      });
    };
  }

  try {
    installXmlHttpRequestInterceptor();
  } catch {
    // Keep fetch interception available if XHR patching is unavailable.
  }

  try {
    installFetchInterceptor();
  } catch {
    // Native networking remains untouched if fetch patching is unavailable.
  }
})();
