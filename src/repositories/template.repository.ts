import { Template } from '../models';

export const findTemplateByTemplateId = (templateId: string) => Template.findByTemplateId(templateId);
