export interface CreateTemplateRequestDto {
  name: string;
  content: string;
  description?: string;
  category: string;
  variables: Array<{
    name: string;
    type: 'string' | 'number' | 'date';
    required: boolean;
    description?: string;
    defaultValue?: string;
    pattern?: string;
  }>;
}

export interface TemplateResponseDto {
  templateId: string;
  name: string;
  content: string;
  description?: string;
  category: string;
  variables: Array<{
    name: string;
    type: 'string' | 'number' | 'date';
    required: boolean;
    description?: string;
    defaultValue?: string;
    pattern?: string;
  }>;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateTemplateRequestDto {
  name?: string;
  content?: string;
  description?: string;
  category?: string;
  variables?: Array<{
    name: string;
    type: 'string' | 'number' | 'date';
    required: boolean;
    description?: string;
    defaultValue?: string;
    pattern?: string;
  }>;
  isActive?: boolean;
}
