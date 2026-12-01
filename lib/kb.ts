export interface KbCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  sort_order: number;
  active: number;
  device_count?: number;
  guide_count?: number;
  article_count?: number;
}

export interface KbDevice {
  id: string;
  category_id: string;
  category_name: string;
  category_icon?: string;
  name: string;
  model_number: string;
  manufacturer: string;
  image_url: string | null;
  description: string | null;
  specifications: string | null;
  safety_precautions: string | null;
  connection_details: string | null;
  pdf_manual_url: string | null;
  pdf_manual_name: string | null;
  wiring_diagram_url: string | null;
  wiring_diagram_name: string | null;
  qr_code_data: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  guide_count?: number;
  article_count?: number;
}

export interface KbInstallationStep {
  id: string;
  guide_id: string;
  step_number: number;
  title: string;
  instructions: string;
  image_url: string | null;
  video_url: string | null;
  important_notes: string | null;
  warning_message: string | null;
  sort_order: number;
}

export interface KbInstallationGuide {
  id: string;
  device_id: string | null;
  device_category: string;
  device_model: string;
  title: string;
  estimated_time_minutes: number;
  required_tools: string | null;
  required_materials: string | null;
  prerequisites: string | null;
  safety_precautions: string | null;
  wiring_diagram_url: string | null;
  configuration_instructions: string | null;
  app_pairing_procedure: string | null;
  common_mistakes: string | null;
  handover_procedure: string | null;
  testing_checklist: string | null;
  version: number;
  published: number;
  created_at: string;
  updated_at: string;
  device_name?: string;
  device_image?: string;
  step_count?: number;
}

export interface KbTroubleshootingArticle {
  id: string;
  device_id: string | null;
  device_category: string;
  device_model: string;
  title: string;
  symptoms: string;
  possible_causes: string;
  diagnostic_procedure: string;
  solution: string;
  required_tools: string | null;
  precautions: string | null;
  reference_image_url: string | null;
  escalation_instructions: string | null;
  severity: "Low" | "Medium" | "High" | "Critical";
  error_codes: string | null;
  tags: string | null;
  published: number;
  views: number;
  helpful_count: number;
  not_helpful_count: number;
  submission_id: string | null;
  created_at: string;
  updated_at: string;
  device_name?: string;
  device_image?: string;
  guide_id?: string;
  guide_title?: string;
}

export interface KbSubmission {
  id: string;
  employee_id: string;
  employee_name: string;
  title: string;
  device_category: string;
  device_model: string;
  device_id: string | null;
  project_customer_ref: string | null;
  problem_description: string;
  symptoms: string;
  possible_cause: string | null;
  troubleshooting_steps: string | null;
  final_solution: string;
  tools_materials: string | null;
  media_urls: string | null;
  additional_notes: string | null;
  status: "Draft" | "Submitted" | "Under Review" | "Approved" | "Rejected" | "Published";
  admin_notes: string | null;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  published_article_id: string | null;
  created_at: string;
  updated_at: string;
  linked_device_name?: string;
}

export interface KbFeedbackItem {
  id: string;
  article_type: "installation_guide" | "troubleshooting_article";
  article_id: string;
  article_title: string;
  is_helpful: number;
  feedback_text: string | null;
  submitted_by: string;
  submitted_by_name: string;
  reviewed_by_admin: number;
  created_at: string;
  user_email?: string;
  user_role?: string;
}
