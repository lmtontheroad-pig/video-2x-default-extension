(function initializeQualityCore(globalObject) {
  "use strict";

  const GLOBAL_INTERFACE_NAME = "__xVideo2xHqQualityCore_v1__";
  const STREAM_INFO_PATTERN = /^\s*#EXT-X-STREAM-INF\s*:(.*)$/i;
  const MAX_PREFERRED_SHORTER_DIMENSION = 720;
  const PREFERRED_VARIANT_BANDWIDTH = 1;
  const DEPRIORITIZED_VARIANT_BANDWIDTH = 2147483647;

  function isTargetPlaylistUrl(url) {
    try {
      const parsedUrl = url instanceof URL ? url : new URL(String(url));
      return (
        parsedUrl.protocol === "https:" &&
        parsedUrl.hostname.toLowerCase() === "video.twimg.com" &&
        /\.m3u8$/i.test(parsedUrl.pathname)
      );
    } catch {
      return false;
    }
  }

  function isMasterPlaylist(text) {
    if (typeof text !== "string" || text.length === 0) {
      return false;
    }

    return (
      /^\uFEFF?#EXTM3U(?:\r\n|\n|\r|$)/.test(text) &&
      /^\s*#EXT-X-STREAM-INF\s*:/im.test(text)
    );
  }

  function parseAttributeList(text) {
    const attributes = Object.create(null);
    if (typeof text !== "string") {
      return attributes;
    }

    let input = text;
    if (/^\s*#/.test(input)) {
      const colonIndex = input.indexOf(":");
      input = colonIndex === -1 ? "" : input.slice(colonIndex + 1);
    }

    let index = 0;
    while (index < input.length) {
      while (
        index < input.length &&
        (input[index] === "," || input[index] === " " || input[index] === "\t")
      ) {
        index += 1;
      }

      const keyStart = index;
      while (index < input.length && input[index] !== "=" && input[index] !== ",") {
        index += 1;
      }

      const key = input.slice(keyStart, index).trim().toUpperCase();
      if (!key || input[index] !== "=") {
        while (index < input.length && input[index] !== ",") {
          index += 1;
        }
        continue;
      }

      index += 1;
      while (index < input.length && (input[index] === " " || input[index] === "\t")) {
        index += 1;
      }

      let value = "";
      if (input[index] === "\"") {
        index += 1;
        while (index < input.length) {
          const character = input[index];
          if (character === "\"") {
            index += 1;
            break;
          }

          if (character === "\\" && index + 1 < input.length) {
            value += input[index + 1];
            index += 2;
          } else {
            value += character;
            index += 1;
          }
        }

        while (index < input.length && input[index] !== ",") {
          index += 1;
        }
      } else {
        const valueStart = index;
        while (index < input.length && input[index] !== ",") {
          index += 1;
        }
        value = input.slice(valueStart, index).trim();
      }

      attributes[key] = value;
    }

    return attributes;
  }

  function parsePositiveInteger(value) {
    if (typeof value !== "string" || !/^\d+$/.test(value.trim())) {
      return 0;
    }

    const parsed = Number.parseInt(value, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
  }

  function parseMasterPlaylist(text) {
    if (!isMasterPlaylist(text)) {
      return [];
    }

    const lines = text.split(/\r\n|\n|\r/);
    const variants = [];

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const match = STREAM_INFO_PATTERN.exec(lines[lineIndex]);
      if (!match) {
        continue;
      }

      const uriIndex = lineIndex + 1;
      if (uriIndex >= lines.length) {
        continue;
      }

      const uriLine = lines[uriIndex].trim();
      if (!uriLine || uriLine.startsWith("#")) {
        continue;
      }

      const attributes = parseAttributeList(match[1]);
      const resolutionMatch =
        typeof attributes.RESOLUTION === "string"
          ? /^(\d+)\s*x\s*(\d+)$/i.exec(attributes.RESOLUTION.trim())
          : null;
      const width = resolutionMatch ? parsePositiveInteger(resolutionMatch[1]) : 0;
      const height = resolutionMatch ? parsePositiveInteger(resolutionMatch[2]) : 0;
      const pixelArea = width > 0 && height > 0 ? width * height : 0;
      const shorterDimension = width > 0 && height > 0 ? Math.min(width, height) : 0;

      const variant = {
        infoLine: lines[lineIndex],
        uriLine,
        width,
        height,
        pixelArea,
        shorterDimension,
        bandwidth: parsePositiveInteger(attributes.BANDWIDTH),
        averageBandwidth: parsePositiveInteger(attributes["AVERAGE-BANDWIDTH"]),
        originalIndex: variants.length
      };

      Object.defineProperties(variant, {
        _infoLineIndex: {
          value: lineIndex,
          enumerable: false
        },
        _uriLineIndex: {
          value: uriIndex,
          enumerable: false
        }
      });

      variants.push(variant);
      lineIndex = uriIndex;
    }

    return variants;
  }

  function selectHighestVariant(variants, maxShorterDimension = Number.POSITIVE_INFINITY) {
    if (!Array.isArray(variants) || variants.length === 0) {
      return null;
    }

    const validVariants = variants.filter(
      (variant) =>
        variant &&
        typeof variant.uriLine === "string" &&
        variant.uriLine.trim().length > 0
    );
    if (validVariants.length === 0) {
      return null;
    }

    let candidateVariants = validVariants;
    if (Number.isFinite(maxShorterDimension) && maxShorterDimension > 0) {
      const variantsWithinCap = validVariants.filter(
        (variant) =>
          variant.shorterDimension > 0 &&
          variant.shorterDimension <= maxShorterDimension
      );

      if (variantsWithinCap.length > 0) {
        candidateVariants = variantsWithinCap;
      } else {
        const variantsWithResolution = validVariants.filter(
          (variant) => variant.shorterDimension > 0
        );
        if (variantsWithResolution.length > 0) {
          const lowestAvailableShorterDimension = Math.min(
            ...variantsWithResolution.map((variant) => variant.shorterDimension)
          );
          candidateVariants = variantsWithResolution.filter(
            (variant) =>
              variant.shorterDimension === lowestAvailableShorterDimension
          );
        }
      }
    }

    const qualityBandwidth = (variant) =>
      variant.averageBandwidth > 0 ? variant.averageBandwidth : variant.bandwidth || 0;

    return candidateVariants.reduce((best, candidate) => {
      const comparisons = [
        [candidate.pixelArea || 0, best.pixelArea || 0],
        [candidate.shorterDimension || 0, best.shorterDimension || 0],
        [qualityBandwidth(candidate), qualityBandwidth(best)],
        [candidate.bandwidth || 0, best.bandwidth || 0],
        [candidate.originalIndex || 0, best.originalIndex || 0]
      ];

      for (const [candidateValue, bestValue] of comparisons) {
        if (candidateValue !== bestValue) {
          return candidateValue > bestValue ? candidate : best;
        }
      }

      return best;
    });
  }

  function splitAttributeSegments(attributeText) {
    const segments = [];
    let segmentStart = 0;
    let insideQuotes = false;

    for (let index = 0; index < attributeText.length; index += 1) {
      const character = attributeText[index];
      if (character === "\"" && attributeText[index - 1] !== "\\") {
        insideQuotes = !insideQuotes;
      } else if (character === "," && !insideQuotes) {
        segments.push(attributeText.slice(segmentStart, index));
        segmentStart = index + 1;
      }
    }

    segments.push(attributeText.slice(segmentStart));
    return segments;
  }

  function rewriteVariantBandwidth(infoLine, bandwidth) {
    const colonIndex = infoLine.indexOf(":");
    if (colonIndex === -1) {
      return infoLine;
    }

    const prefix = infoLine.slice(0, colonIndex + 1);
    const segments = splitAttributeSegments(infoLine.slice(colonIndex + 1));
    let foundBandwidth = false;

    const rewrittenSegments = segments.map((segment) => {
      const match = /^(\s*)([A-Z0-9-]+)(\s*=\s*)(.*)$/i.exec(segment);
      if (!match) {
        return segment;
      }

      const attributeName = match[2].toUpperCase();
      if (attributeName !== "BANDWIDTH" && attributeName !== "AVERAGE-BANDWIDTH") {
        return segment;
      }

      if (attributeName === "BANDWIDTH") {
        foundBandwidth = true;
      }
      return `${match[1]}${match[2]}${match[3]}${bandwidth}`;
    });

    if (!foundBandwidth) {
      rewrittenSegments.push(`BANDWIDTH=${bandwidth}`);
    }
    return prefix + rewrittenSegments.join(",");
  }

  function rewriteMasterPlaylist(text) {
    if (!isMasterPlaylist(text)) {
      return text;
    }

    try {
      const variants = parseMasterPlaylist(text);
      if (variants.length < 2) {
        return text;
      }

      const allStreamInfoLines = text.match(/^\s*#EXT-X-STREAM-INF\s*:/gim) || [];
      if (allStreamInfoLines.length !== variants.length) {
        return text;
      }

      const selectedVariant = selectHighestVariant(
        variants,
        MAX_PREFERRED_SHORTER_DIMENSION
      );
      if (!selectedVariant) {
        return text;
      }

      const lines = text.split(/\r\n|\n|\r/);
      for (const variant of variants) {
        const preferredBandwidth =
          variant === selectedVariant
            ? PREFERRED_VARIANT_BANDWIDTH
            : DEPRIORITIZED_VARIANT_BANDWIDTH;
        lines[variant._infoLineIndex] = rewriteVariantBandwidth(
          variant.infoLine,
          preferredBandwidth
        );
      }

      const newlineMatch = text.match(/\r\n|\n|\r/);
      const newline = newlineMatch ? newlineMatch[0] : "\n";
      const rewritten = lines.join(newline);

      if (
        rewritten.trim().length === 0 ||
        !/^\s*#EXT-X-STREAM-INF\s*:/im.test(rewritten)
      ) {
        return text;
      }

      const remainingVariants =
        rewritten.match(/^\s*#EXT-X-STREAM-INF\s*:/gim) || [];
      return remainingVariants.length === variants.length ? rewritten : text;
    } catch {
      return text;
    }
  }

  const interfaceObject = Object.freeze({
    isTargetPlaylistUrl,
    isMasterPlaylist,
    parseAttributeList,
    parseMasterPlaylist,
    selectHighestVariant,
    rewriteMasterPlaylist
  });

  if (typeof module === "object" && module && module.exports) {
    module.exports = interfaceObject;
  }

  if (!Object.prototype.hasOwnProperty.call(globalObject, GLOBAL_INTERFACE_NAME)) {
    Object.defineProperty(globalObject, GLOBAL_INTERFACE_NAME, {
      value: interfaceObject,
      enumerable: false,
      writable: false,
      configurable: false
    });
  }
})(typeof globalThis === "object" ? globalThis : this);
