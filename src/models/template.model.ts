import mongoose, { Schema, Document, Model } from 'mongoose';
import { MessageTemplate } from '../types/index';

export interface TemplateStatics {
  findByTemplateId(templateId: string): Promise<TemplateDocument | null>;
  findByCategory(category: string): Promise<TemplateDocument[]>;
  findActiveTemplates(): Promise<TemplateDocument[]>;
  findByName(name: string): Promise<TemplateDocument | null>;
}

export interface TemplateDocument extends Document, Omit<MessageTemplate, 'templateId'> {
  templateId: string;
}

const templateSchema = new Schema<TemplateDocument>({
  templateId: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  content: { type: String, required: true },
  description: { type: String, default: undefined },
  category: { type: String, required: true },
  variables: [{ name: { type: String, required: true }, type: { type: String, enum: ['string', 'number', 'date'], required: true }, required: { type: Boolean, required: true }, description: String, defaultValue: String, pattern: String }],
  isActive: { type: Boolean, default: true }
}, { timestamps: true, versionKey: false });

templateSchema.index({ category: 1, isActive: 1 });
templateSchema.index({ name: 1 });

templateSchema.statics.findByTemplateId = function(templateId: string): Promise<TemplateDocument | null> {
  return this.findOne({ templateId }).lean();
};

templateSchema.statics.findByCategory = function(category: string): Promise<TemplateDocument[]> {
  return this.find({ category, isActive: true }).lean();
};

templateSchema.statics.findActiveTemplates = function(): Promise<TemplateDocument[]> {
  return this.find({ isActive: true }).lean();
};

templateSchema.statics.findByName = function(name: string): Promise<TemplateDocument | null> {
  return this.findOne({ name, isActive: true }).lean();
};

export const Template: Model<TemplateDocument> & TemplateStatics = (mongoose.models.Template as Model<TemplateDocument> & TemplateStatics) || mongoose.model<TemplateDocument, Model<TemplateDocument> & TemplateStatics>('Template', templateSchema);
