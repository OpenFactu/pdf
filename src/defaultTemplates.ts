import type { DocType } from './types';
import { NEUTRAL_VISUAL_OPTIONS, type VisualOptions } from './visualOptionsSchema';
import { buildVisualTemplate } from './visualTemplateBuilder';

export type { DocType };

/**
 * Genera la plantilla HTML por defecto para un tipo de documento: el formato
 * neutro. Delega en `buildVisualTemplate` — de esta forma, la plantilla default
 * y las plantillas editadas desde el editor visual comparten el mismo generador
 * y tienen la misma estructura.
 */
export function getDefaultTemplate(
  docType: DocType,
  overrides?: { title?: string; partnerLabel?: string; layout?: VisualOptions['layout'] },
): string {
  if (!overrides) return buildVisualTemplate(docType, NEUTRAL_VISUAL_OPTIONS);
  return buildVisualTemplate(docType, {
    ...NEUTRAL_VISUAL_OPTIONS,
    ...(overrides.title ? { customTitle: overrides.title } : {}),
    ...(overrides.partnerLabel ? { partnerLabel: overrides.partnerLabel } : {}),
    ...(overrides.layout ? { layout: overrides.layout } : {}),
  });
}

/**
 * Nombre de la plantilla por defecto para un tipo. Para los 6 core devuelve
 * el nombre histórico exacto (byte-idéntico, no romper el resync de
 * plantillas factory); para tipos nuevos genera `"{label} - Estándar"`.
 */
export function getDefaultTemplateName(docType: DocType, label?: string): string {
  return DEFAULT_TEMPLATE_NAMES[docType] ?? `${label ?? docType} - Estándar`;
}

export const DEFAULT_TEMPLATE_NAMES: Record<DocType, string> = {
  SINV: 'Factura de Venta - Estándar',
  PINV: 'Factura de Compra - Estándar',
  SDN: 'Albarán de Venta - Estándar',
  PDN: 'Albarán de Compra - Estándar',
  SO: 'Pedido de Venta - Estándar',
  PO: 'Pedido de Compra - Estándar',
};

export const ALL_DOC_TYPES: DocType[] = ['SINV', 'PINV', 'SDN', 'PDN', 'SO', 'PO'];
