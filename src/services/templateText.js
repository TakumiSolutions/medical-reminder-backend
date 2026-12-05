// The words of a template message as the customer sees them, for the WhatsApp inbox: the
// approved template's text from Meta with the values we sent put in place of {{1}}, {{2}}, …
// Needs the branch's WhatsApp Business Account id (WHATSAPP_BUSINESS_ACCOUNT_ID); without it,
// or when Meta cannot be reached, callers keep their short summary.
import { env } from '../config/env.js';
import { cleanParam } from './whatsappClient.js';

const TIMEOUT_MS = 10_000;
const CACHE_MS = 60 * 60 * 1000;
const FAILURE_CACHE_MS = 5 * 60 * 1000;

// "waba|name|language" -> { components | null, until }
const cache = new Map();

/** Clears the template cache (tests). */
export function clearTemplateCache() {
  cache.clear();
}

const fill = (text, params) => text.replace(/\{\{(\d+)\}\}/g, (match, n) => (params[n - 1] !== undefined ? cleanParam(params[n - 1]) : match));

/**
 * Template components (from Meta) rendered as plain text: a document header as "[PDF] name",
 * a text header, the body with `params` filled in, the footer and the button labels.
 */
export function renderTemplate(components, { params = [], filename } = {}) {
  const parts = [];
  for (const component of components ?? []) {
    const type = String(component.type ?? '').toUpperCase();
    if (type === 'HEADER') {
      if (component.format === 'TEXT' && component.text) parts.push(component.text);
      else if (component.format === 'DOCUMENT') parts.push(`[PDF]${filename ? ` ${filename}` : ''}`);
      else if (component.format) parts.push(`[${component.format.charAt(0)}${component.format.slice(1).toLowerCase()}]`);
    } else if (type === 'BODY' && component.text) {
      parts.push(fill(component.text, params));
    } else if (type === 'FOOTER' && component.text) {
      parts.push(component.text);
    } else if (type === 'BUTTONS' && component.buttons?.length) {
      parts.push(component.buttons.map((b) => `[${b.text}]`).join(' '));
    }
  }
  return parts.join('\n\n').trim();
}

async function fetchComponents(config, name) {
  const url = new URL(`https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${encodeURIComponent(config.businessAccountId)}/message_templates`);
  url.searchParams.set('name', name);
  url.searchParams.set('fields', 'name,language,components');
  url.searchParams.set('limit', '50');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${config.accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? `HTTP ${response.status}`);
  // `name` matches by prefix, so pick the exact name and language.
  const template = payload?.data?.find((t) => t.name === name && t.language === config.language);
  if (!template) throw new Error(`template "${name}" (${config.language}) not found`);
  return template.components;
}

async function componentsFor(config, name) {
  const key = `${config.businessAccountId}|${name}|${config.language}`;
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.components;
  try {
    const components = await fetchComponents(config, name);
    cache.set(key, { components, until: Date.now() + CACHE_MS });
    return components;
  } catch (error) {
    console.warn(`Could not read WhatsApp template ${name} for the inbox: ${error.message}`);
    cache.set(key, { components: null, until: Date.now() + FAILURE_CACHE_MS });
    return null;
  }
}

/**
 * The full text of a sent template message, or `fallback` when the template's words are not
 * available. Never throws.
 */
export async function sentTemplateText(config, { templateName, params, filename, fallback }) {
  if (!config.businessAccountId || !templateName) return fallback;
  const components = await componentsFor(config, templateName);
  return (components && renderTemplate(components, { params, filename })) || fallback;
}
