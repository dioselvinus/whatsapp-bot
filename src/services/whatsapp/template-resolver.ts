import { Template } from '../../models';

export async function resolveTemplateContent(templateId?: string, templateVariables?: Record<string, unknown>): Promise<string | null> {
  if (!templateId) return null;
  const template = await Template.findByTemplateId(templateId);
  if (!template || !template.isActive) return null;

  let content = template.content || '';
  if (template.variables && Array.isArray(template.variables) && templateVariables) {
    for (const variable of template.variables) {
      const value = templateVariables[variable.name];
      if (variable.required && (value === undefined || value === null)) {
        throw new Error(`Missing required template variable: ${variable.name}`);
      }
      if (value !== undefined && value !== null) {
        content = content.replace(new RegExp(`{{\\s*${variable.name}\\s*}}`, 'g'), String(value));
      }
    }
    // remove any remaining placeholders
    content = content.replace(/{{\s*[^}]+\s*}}/g, '');
  }

  return content;
}
