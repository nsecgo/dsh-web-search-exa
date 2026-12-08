/**
 * `ExaSearchProvider`: a `WebSearchProvider` backed by the Exa search API
 * (`POST /search` with highlight contents). It maps the first non-blank
 * highlight to a bounded `snippet` plus the full `summary`, maps
 * `publishedDate` to `publishedAt`, drops entries without a highlight, and
 * omits `content` because Exa returns no generated answer.
 * @module dsh-web-search-exa/provider
 */

import { WebError } from '@deepseek-ai/dsh-web'

/** Stable id this provider registers under. */
export const EXA_PROVIDER_ID = 'exa'

/** Default Exa search endpoint; `/search` is the operation. */
export const EXA_DEFAULT_BASE_URL = 'https://api.exa.ai'

/** Default retrieval mode: let Exa pick between keyword and neural search. */
export const EXA_DEFAULT_SEARCH_TYPE = 'auto'

/** Default number of highlight sentences requested per result. */
export const EXA_DEFAULT_HIGHLIGHTS_PER_RESULT = 1

/** Display cap for one result `snippet`; the full highlight travels as `summary`. */
export const EXA_SNIPPET_MAX_CHARS = 300

/** Attribution header sent on every request. */
const USER_AGENT = 'deepseek-harness/0.0.1'

/**
 * Map one Exa result to a normalized source, or `undefined` when it carries no
 * portable snippet. An entry with no non-blank highlight is dropped: the seam
 * has no other field to derive a snippet from, and inventing one would lie.
 *
 * The full highlight is exposed as `summary` (the model-facing excerpt, which
 * `dsh-tool-web` bounds to 800 characters); `snippet` keeps a short display
 * excerpt so a long highlight cannot flood a card or the source list.
 *
 * @param {object} result - one entry of Exa's `results[]`.
 * @returns {object | undefined} the normalized source, if any.
 */
export function mapExaResult(result) {
  const highlight = result.highlights?.find(highlight => highlight.trim().length > 0)
  if (highlight === undefined) return undefined
  return {
    url: result.url,
    ...result.title != null && result.title.length > 0 ? { title: result.title } : {},
    snippet: exaDisplaySnippet(highlight),
    summary: highlight,
    ...result.publishedDate != null && result.publishedDate.length > 0 ? { publishedAt: result.publishedDate } : {},
  }
}

/**
 * Map an Exa response envelope to a normalized search result. Exa returns no
 * generated answer, so `content` is omitted; the web service owns the final
 * `maxResults` truncation, so `truncated` is false here.
 *
 * @param {object} response - the parsed `POST /search` response body.
 * @returns {object} the normalized result.
 */
export function mapExaResponse(response) {
  const sources = (response.results ?? [])
    .map(mapExaResult)
    .filter(source => source !== undefined)
  return { sources, truncated: false }
}

/** The Exa-backed search provider; HTTP redirects fail as `WEB_PROVIDER_ERROR`. */
export class ExaSearchProvider {
  id = EXA_PROVIDER_ID
  title = 'Exa'
  description = {
    en: 'Keyword or neural web search through Exa with highlight snippets and publication dates. Set EXA_API_KEY in the launch environment and restart DSH; page fetching is unchanged.',
    zh: '通过 Exa 执行关键词或神经网络网页搜索，返回摘要片段与发布日期。需在启动环境设置 EXA_API_KEY 并重启 DSH；网页获取不受影响。',
  }

  /** @param {object} options - resolved provider options from the plugin's `apply`. */
  constructor(options) {
    this.options = options
  }

  available() {
    return this.options.apiKey.length > 0
      && isValidBaseUrl(this.options.baseURL)
      && isPositiveInteger(this.options.highlightsPerResult)
      && (this.options.numResults === undefined || isPositiveInteger(this.options.numResults))
  }

  async search(request, signal) {
    // A per-request bound wins over the configured default; either may be absent.
    const numResults = request.maxResults ?? this.options.numResults
    let response
    try {
      response = await fetch(`${this.options.baseURL}/search`, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'authorization': `Bearer ${this.options.apiKey}`,
          'content-type': 'application/json',
          'accept': 'application/json',
          'user-agent': USER_AGENT,
        },
        body: JSON.stringify({
          query: request.query,
          type: this.options.searchType,
          contents: { highlights: { highlightsPerUrl: this.options.highlightsPerResult } },
          ...numResults !== undefined ? { numResults } : {},
        }),
        ...signal !== undefined ? { signal } : {},
      })
    } catch (error) {
      if (isAbortError(error)) throw new WebError('Exa search aborted', 'WEB_ABORTED', { cause: error })
      throw new WebError(`Exa search request failed: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }

    if (!response.ok) {
      const status = response.status
      let message = `Exa API error (HTTP ${status})`
      try {
        const parsed = await response.json()
        const detail = parsed.error ?? parsed.message
        if (detail !== undefined && detail.length > 0) message = detail
      } catch (error) {
        // An abort fired mid-body must surface as WEB_ABORTED, not be swallowed
        // into a generic HTTP-error message — cancellation is not a provider error.
        if (isAbortError(error)) throw new WebError('Exa search aborted', 'WEB_ABORTED', { cause: error })
        // Otherwise the HTTP status is already captured above; a malformed or
        // non-JSON error body can only cost a richer provider message, never the real error.
      }
      throw new WebError(message, 'WEB_PROVIDER_ERROR')
    }

    try {
      const payload = await response.json()
      return mapExaResponse(payload)
    } catch (error) {
      if (isAbortError(error)) throw new WebError('Exa search aborted', 'WEB_ABORTED', { cause: error })
      throw new WebError(`Exa returned an unprocessable response body: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
  }
}

/** True when `baseURL` parses as an absolute URL (a cheap local config check). */
function isValidBaseUrl(baseURL) {
  return URL.canParse(baseURL)
}

/**
 * Trim one highlight to the display snippet cap without splitting a surrogate
 * pair; an ellipsis marks the cut. The full text stays available as `summary`.
 *
 * @param {string} highlight - a non-blank Exa highlight.
 * @returns {string} the bounded display snippet.
 */
function exaDisplaySnippet(highlight) {
  const characters = Array.from(highlight)
  return characters.length <= EXA_SNIPPET_MAX_CHARS
    ? highlight
    : `${characters.slice(0, EXA_SNIPPET_MAX_CHARS - 1).join('')}…`
}

/** True for a request limit that can be sent to Exa (a positive whole number). */
function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0
}

/** True for a fetch/`AbortSignal` abort, surfaced as `WEB_ABORTED`. */
function isAbortError(error) {
  return error instanceof DOMException && error.name === 'AbortError'
}
