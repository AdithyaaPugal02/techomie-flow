import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
export const users=sqliteTable("users",{id:text("id").primaryKey(),email:text("email").notNull().unique(),name:text("name").notNull(),phone:text("phone"),profileImage:text("profile_image"),notificationPreferences:text("notification_preferences",{mode:"json"}),permissions:text("permissions",{mode:"json"}),role:text("role",{enum:["admin","crm","sales","technician","dealer"]}).notNull(),passwordHash:text("password_hash").notNull(),passwordSalt:text("password_salt").notNull(),active:integer("active",{mode:"boolean"}).notNull().default(true),lastLogin:text("last_login"),createdAt:text("created_at").notNull()});
export const sessions=sqliteTable("sessions",{id:text("id").primaryKey(),userId:text("user_id").notNull().references(()=>users.id),tokenHash:text("token_hash").notNull().unique(),expiresAt:text("expires_at").notNull(),createdAt:text("created_at").notNull()});
export const customers=sqliteTable("customers",{id:integer("id").primaryKey({autoIncrement:true}),customerCode:text("customer_code").unique(),customerType:text("customer_type").notNull().default("Individual"),name:text("name").notNull(),displayName:text("display_name"),primaryContact:text("primary_contact"),phone:text("phone").notNull(),whatsapp:text("whatsapp"),email:text("email"),alternatePhone:text("alternate_phone"),gstin:text("gstin"),pan:text("pan"),billingAddress:text("billing_address"),city:text("city"),state:text("state").default("Tamil Nadu"),pincode:text("pincode"),country:text("country").default("India"),notes:text("notes"),tags:text("tags",{mode:"json"}),status:text("status").default("Prospect"),assignedTo:text("assigned_to").references(()=>users.id),leadSource:text("lead_source"),archived:integer("archived",{mode:"boolean"}).notNull().default(false),createdAt:text("created_at").notNull()});
export const sites=sqliteTable("sites",{id:integer("id").primaryKey({autoIncrement:true}),customerId:integer("customer_id").notNull().references(()=>customers.id),name:text("name").notNull(),address:text("address").notNull(),buildingType:text("building_type")});
export const products=sqliteTable("products",{id:integer("id").primaryKey({autoIncrement:true}),name:text("name").notNull(),category:text("category").notNull(),subcategory:text("subcategory"),series:text("series"),brand:text("brand").default("Noviq"),shortDescription:text("short_description"),description:text("description"),hsn:text("hsn"),unit:text("unit").default("Nos"),taxRate:real("tax_rate").default(18),warranty:text("warranty"),active:integer("active",{mode:"boolean"}).default(true),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const variants=sqliteTable("variants",{id:integer("id").primaryKey({autoIncrement:true}),productId:integer("product_id").notNull().references(()=>products.id),sku:text("sku").notNull().unique(),name:text("name").notNull(),attributes:text("attributes",{mode:"json"}),sellingPrice:real("selling_price").notNull(),minimumPrice:real("minimum_price"),purchaseCost:real("purchase_cost").notNull(),taxRate:real("tax_rate").default(18),hsn:text("hsn"),warranty:text("warranty"),imageKey:text("image_key"),active:integer("active",{mode:"boolean"}).notNull().default(true)});
export const quotations=sqliteTable("quotations",{id:integer("id").primaryKey({autoIncrement:true}),number:text("number").notNull().unique(),revision:integer("revision").default(0),customerId:integer("customer_id").references(()=>customers.id),siteId:text("site_id").references(()=>customerSites.id),title:text("title"),quoteType:text("quote_type").default("Standard Product Quotation"),category:text("category"),quoteDate:text("quote_date"),validUntil:text("valid_until"),status:text("status").default("Draft"),snapshot:text("snapshot",{mode:"json"}).notNull(),total:real("total").notNull(),sentAmount:real("sent_amount").default(0),acceptedAmount:real("accepted_amount").default(0),salesId:text("sales_id").references(()=>users.id),lastFollowup:text("last_followup"),pdfKey:text("pdf_key"),archived:integer("archived",{mode:"boolean"}).notNull().default(false),createdBy:text("created_by").references(()=>users.id),createdAt:text("created_at").notNull(),updatedAt:text("updated_at")});
export const auditLog=sqliteTable("audit_log",{id:integer("id").primaryKey({autoIncrement:true}),userId:text("user_id").references(()=>users.id),action:text("action").notNull(),entityType:text("entity_type").notNull(),entityId:text("entity_id").notNull(),createdAt:text("created_at").notNull()});
export const leads=sqliteTable("leads",{id:text("id").primaryKey(),leadDate:text("lead_date").notNull(),customerName:text("customer_name").notNull(),customerType:text("customer_type").default("Individual"),phone:text("phone").notNull(),whatsapp:text("whatsapp"),email:text("email"),preferredCommunication:text("preferred_communication").default("Call"),existingCustomer:integer("existing_customer",{mode:"boolean"}).default(false),customerId:integer("customer_id").references(()=>customers.id),siteId:text("site_id").references(()=>customerSites.id),siteName:text("site_name"),city:text("city"),pincode:text("pincode"),address:text("address"),mapsUrl:text("maps_url"),siteContactName:text("site_contact_name"),siteContactPhone:text("site_contact_phone"),propertyType:text("property_type"),constructionStage:text("construction_stage"),projectTimeline:text("project_timeline"),source:text("source"),requirement:text("requirement"),requirementCategories:text("requirement_categories",{mode:"json"}),budget:text("budget"),estimatedValue:real("estimated_value").default(0),priority:text("priority").default("Warm"),details:text("details"),decisionMaker:text("decision_maker"),decisionContact:text("decision_contact"),decisionMakerCount:integer("decision_maker_count").default(1),expectedDecisionDate:text("expected_decision_date"),competitor:text("competitor"),assignedTo:text("assigned_to").references(()=>users.id),leadOwner:text("lead_owner").references(()=>users.id),followupAt:text("followup_at"),nextAction:text("next_action"),status:text("status").notNull().default("New"),lostReason:text("lost_reason"),lostNote:text("lost_note"),futureReminder:text("future_reminder"),lastActivityAt:text("last_activity_at"),notes:text("notes"),archived:integer("archived",{mode:"boolean"}).notNull().default(false),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const customerSites=sqliteTable("customer_sites",{id:text("id").primaryKey(),customerId:integer("customer_id").notNull().references(()=>customers.id),siteCode:text("site_code").unique(),name:text("name").notNull(),address:text("address").notNull(),city:text("city"),state:text("state").default("Tamil Nadu"),pincode:text("pincode"),mapsUrl:text("maps_url"),contactName:text("contact_name"),contactPhone:text("contact_phone"),propertyType:text("property_type"),constructionStage:text("construction_stage"),floors:text("floors",{mode:"json"}),neutralWire:text("neutral_wire"),surveyNotes:text("survey_notes"),electricalReadiness:text("electrical_readiness"),networkDetails:text("network_details"),accessRequirements:text("access_requirements"),status:text("status").default("Active"),archived:integer("archived",{mode:"boolean"}).notNull().default(false)});
export const activities=sqliteTable("activities",{id:integer("id").primaryKey({autoIncrement:true}),entityType:text("entity_type").notNull(),entityId:text("entity_id").notNull(),type:text("type").notNull(),content:text("content").notNull(),dueAt:text("due_at"),completedAt:text("completed_at"),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull()});
export const projects=sqliteTable("projects",{id:text("id").primaryKey(),customerId:integer("customer_id").notNull().references(()=>customers.id),siteId:text("site_id").notNull().references(()=>customerSites.id),quotationId:integer("quotation_id").references(()=>quotations.id),quotationRevision:integer("quotation_revision").default(0),leadId:text("lead_id").references(()=>leads.id),siteVisitId:text("site_visit_id").references(()=>siteVisits.id),title:text("title").notNull(),category:text("category").default("Smart Home Automation"),scope:text("scope"),scopeSnapshot:text("scope_snapshot",{mode:"json"}),directReason:text("direct_reason"),primaryContact:text("primary_contact"),managerId:text("manager_id").references(()=>users.id),salesId:text("sales_id").references(()=>users.id),status:text("status").notNull(),health:text("health").default("On Track"),value:real("value").notNull(),paymentPlan:text("payment_plan",{mode:"json"}),plannedStart:text("planned_start"),plannedEnd:text("planned_end"),actualStart:text("actual_start"),actualEnd:text("actual_end"),installationAt:text("installation_at"),testingAt:text("testing_at"),handoverAt:text("handover_at"),customerNotes:text("customer_notes"),notes:text("notes"),checklist:text("checklist",{mode:"json"}),siteReadiness:text("site_readiness",{mode:"json"}),testingChecklist:text("testing_checklist",{mode:"json"}),handover:text("handover",{mode:"json"}),archived:integer("archived",{mode:"boolean"}).notNull().default(false),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const payments=sqliteTable("payments",{id:text("id").primaryKey(),projectId:text("project_id").references(()=>projects.id),quotationId:integer("quotation_id").references(()=>quotations.id),customerId:integer("customer_id").references(()=>customers.id),date:text("date").notNull(),amount:real("amount").notNull(),mode:text("mode").notNull(),reference:text("reference").notNull(),receivedBy:text("received_by").notNull().references(()=>users.id),notes:text("notes"),archived:integer("archived",{mode:"boolean"}).notNull().default(false),createdAt:text("created_at").notNull()});
export const expenses=sqliteTable("expenses",{id:text("id").primaryKey(),expenseType:text("expense_type").notNull().default("Claim"),projectId:text("project_id").references(()=>projects.id),customerId:integer("customer_id").references(()=>customers.id),siteId:text("site_id").references(()=>customerSites.id),leadId:text("lead_id").references(()=>leads.id),supplierId:text("supplier_id").references(()=>vendors.id),costCentre:text("cost_centre"),date:text("date").notNull(),category:text("category").notNull(),vendor:text("vendor").notNull().default(""),amount:real("amount").notNull(),approvedAmount:real("approved_amount"),tax:real("tax").notNull().default(0),gstin:text("gstin"),billNumber:text("bill_number"),paidBy:text("paid_by").notNull().default("Employee Personal Money"),mode:text("mode").notNull(),description:text("description"),distanceKm:real("distance_km"),vehicleMileage:real("vehicle_mileage"),petrolPrice:real("petrol_price"),notes:text("notes"),status:text("status").notNull().default("Draft"),approverComment:text("approver_comment"),rejectionReason:text("rejection_reason"),reimbursementDate:text("reimbursement_date"),reimbursementMode:text("reimbursement_mode"),reimbursementReference:text("reimbursement_reference"),payer:text("payer"),duplicateWarning:integer("duplicate_warning",{mode:"boolean"}).notNull().default(false),createdBy:text("created_by").references(()=>users.id),approvedBy:text("approved_by").references(()=>users.id),submittedAt:text("submitted_at"),approvedAt:text("approved_at"),updatedAt:text("updated_at"),archived:integer("archived",{mode:"boolean"}).notNull().default(false),createdAt:text("created_at").notNull()});
export const expenseHistory=sqliteTable("expense_history",{id:text("id").primaryKey(),expenseId:text("expense_id").notNull().references(()=>expenses.id),action:text("action").notNull(),fromStatus:text("from_status"),toStatus:text("to_status"),comment:text("comment"),snapshot:text("snapshot",{mode:"json"}),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull()});
export const attachments=sqliteTable("attachments",{id:text("id").primaryKey(),entityType:text("entity_type").notNull(),entityId:text("entity_id").notNull(),kind:text("kind").notNull(),fileKey:text("file_key").notNull(),fileName:text("file_name").notNull(),contentType:text("content_type").notNull(),size:integer("size").notNull(),uploadedBy:text("uploaded_by").notNull().references(()=>users.id),archived:integer("archived",{mode:"boolean"}).notNull().default(false),createdAt:text("created_at").notNull()});
export const quotationFloors=sqliteTable("quotation_floors",{id:text("id").primaryKey(),quotationId:integer("quotation_id").notNull().references(()=>quotations.id),name:text("name").notNull(),sortOrder:integer("sort_order").notNull().default(0)});
export const quotationRooms=sqliteTable("quotation_rooms",{id:text("id").primaryKey(),floorId:text("floor_id").notNull().references(()=>quotationFloors.id),name:text("name").notNull(),sortOrder:integer("sort_order").notNull().default(0)});
export const quotationItems=sqliteTable("quotation_items",{id:text("id").primaryKey(),quotationId:integer("quotation_id").notNull().references(()=>quotations.id),roomId:text("room_id").notNull().references(()=>quotationRooms.id),productId:integer("product_id"),variantId:integer("variant_id"),snapshot:text("snapshot",{mode:"json"}).notNull(),quantity:real("quantity").notNull(),unitPrice:real("unit_price").notNull(),discount:real("discount").notNull().default(0),taxRate:real("tax_rate").notNull().default(18),taxMode:text("tax_mode").notNull().default("GST"),installation:real("installation").notNull().default(0),note:text("note"),sortOrder:integer("sort_order").notNull().default(0)});
export const quotationRevisions=sqliteTable("quotation_revisions",{id:text("id").primaryKey(),quotationId:integer("quotation_id").notNull().references(()=>quotations.id),revision:integer("revision").notNull(),snapshot:text("snapshot",{mode:"json"}).notNull(),pdfKey:text("pdf_key"),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull()});
export const quotationMilestones=sqliteTable("quotation_milestones",{id:text("id").primaryKey(),quotationId:integer("quotation_id").notNull().references(()=>quotations.id),revision:integer("revision").notNull().default(0),name:text("name").notNull(),percentage:real("percentage"),fixedAmount:real("fixed_amount"),dueTrigger:text("due_trigger"),dueDate:text("due_date"),notes:text("notes"),amount:real("amount").notNull().default(0),sortOrder:integer("sort_order").notNull().default(0)});
export const quotationFiles=sqliteTable("quotation_files",{id:text("id").primaryKey(),quotationId:integer("quotation_id").notNull().references(()=>quotations.id),revision:integer("revision").notNull().default(0),kind:text("kind").notNull(),fileName:text("file_name").notNull(),fileKey:text("file_key").notNull(),contentType:text("content_type"),size:integer("size"),permanent:integer("permanent",{mode:"boolean"}).notNull().default(false),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull()});
export const quotationAcceptances=sqliteTable("quotation_acceptances",{id:text("id").primaryKey(),quotationId:integer("quotation_id").notNull().references(()=>quotations.id),revision:integer("revision").notNull(),decision:text("decision").notNull(),customerName:text("customer_name"),comment:text("comment"),ipAddress:text("ip_address"),userAgent:text("user_agent"),snapshot:text("snapshot",{mode:"json"}).notNull(),createdAt:text("created_at").notNull()});
export const projectTasks=sqliteTable("project_tasks",{id:text("id").primaryKey(),projectId:text("project_id").references(()=>projects.id),title:text("title").notNull(),floorRoom:text("floor_room"),category:text("category").default("Other"),assignedTo:text("assigned_to").references(()=>users.id),assignedBy:text("assigned_by").references(()=>users.id),priority:text("priority").default("Normal"),status:text("status").notNull().default("To Do"),dueAt:text("due_at"),mandatory:integer("mandatory",{mode:"boolean"}).notNull().default(false),completedAt:text("completed_at"),completionProof:text("completion_proof"),notes:text("notes"),sortOrder:integer("sort_order").notNull().default(0),createdAt:text("created_at").notNull()});
export const vendors=sqliteTable("vendors",{id:text("id").primaryKey(),name:text("name").notNull(),phone:text("phone"),email:text("email"),gstin:text("gstin"),address:text("address"),archived:integer("archived",{mode:"boolean"}).notNull().default(false),createdAt:text("created_at").notNull()});
export const projectMaterials=sqliteTable("project_materials",{id:text("id").primaryKey(),projectId:text("project_id").notNull().references(()=>projects.id),quotationItemId:text("quotation_item_id").references(()=>quotationItems.id),name:text("name").notNull(),sku:text("sku"),requiredQty:real("required_qty").notNull(),orderedQty:real("ordered_qty").notNull().default(0),receivedQty:real("received_qty").notNull().default(0),atSiteQty:real("at_site_qty").notNull().default(0),installedQty:real("installed_qty").notNull().default(0),status:text("status").notNull().default("Required"),vendorId:text("vendor_id").references(()=>vendors.id),buyingPrice:real("buying_price"),freight:real("freight").default(0),purchaseReference:text("purchase_reference"),expectedDelivery:text("expected_delivery"),actualReceived:text("actual_received"),updatedAt:text("updated_at").notNull()});
export const zohoInvoices=sqliteTable("zoho_invoices",{id:text("id").primaryKey(),projectId:text("project_id").references(()=>projects.id),quotationId:integer("quotation_id").references(()=>quotations.id),zohoInvoiceId:text("zoho_invoice_id").unique(),invoiceNumber:text("invoice_number").unique(),invoiceDate:text("invoice_date"),pdfKey:text("pdf_key"),externalUrl:text("external_url"),status:text("status").notNull().default("Not Required"),balanceDue:real("balance_due").default(0),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const warranties=sqliteTable("warranties",{id:text("id").primaryKey(),projectId:text("project_id").notNull().references(()=>projects.id),customerId:integer("customer_id").notNull().references(()=>customers.id),siteId:text("site_id").notNull().references(()=>customerSites.id),productSnapshot:text("product_snapshot",{mode:"json"}).notNull(),serialNumber:text("serial_number"),installationDate:text("installation_date").notNull(),startDate:text("start_date").notNull(),replacementEnd:text("replacement_end"),serviceEnd:text("service_end"),status:text("status").notNull().default("Active"),createdAt:text("created_at").notNull()});
export const serviceTickets=sqliteTable("service_tickets",{id:text("id").primaryKey(),customerId:integer("customer_id").notNull().references(()=>customers.id),siteId:text("site_id").notNull().references(()=>customerSites.id),projectId:text("project_id").references(()=>projects.id),warrantyId:text("warranty_id").references(()=>warranties.id),problem:text("problem").notNull(),priority:text("priority").notNull().default("Normal"),assignedTo:text("assigned_to").references(()=>users.id),scheduledAt:text("scheduled_at"),resolution:text("resolution"),partsReplaced:text("parts_replaced"),status:text("status").notNull().default("Open"),archived:integer("archived",{mode:"boolean"}).notNull().default(false),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const amcContracts=sqliteTable("amc_contracts",{id:text("id").primaryKey(),customerId:integer("customer_id").notNull().references(()=>customers.id),siteId:text("site_id").notNull().references(()=>customerSites.id),type:text("type").notNull(),startDate:text("start_date").notNull(),endDate:text("end_date").notNull(),renewalAt:text("renewal_at"),status:text("status").notNull().default("Active"),notes:text("notes"),createdAt:text("created_at").notNull()});
export const settings=sqliteTable("settings",{key:text("key").primaryKey(),value:text("value",{mode:"json"}).notNull(),updatedBy:text("updated_by").notNull().references(()=>users.id),updatedAt:text("updated_at").notNull()});
export const notifications=sqliteTable("notifications",{id:text("id").primaryKey(),userId:text("user_id").references(()=>users.id),type:text("type").notNull(),title:text("title").notNull(),entityType:text("entity_type"),entityId:text("entity_id"),dueAt:text("due_at"),readAt:text("read_at"),createdAt:text("created_at").notNull()});
export const invoiceSequences=sqliteTable("invoice_sequences",{financialYear:text("financial_year").primaryKey(),lastNumber:integer("last_number").notNull().default(0),updatedAt:text("updated_at").notNull()});
export const taxInvoices=sqliteTable("tax_invoices",{id:text("id").primaryKey(),number:text("number").unique(),financialYear:text("financial_year").notNull(),quotationId:integer("quotation_id").references(()=>quotations.id),projectId:text("project_id").references(()=>projects.id),customerId:integer("customer_id").notNull().references(()=>customers.id),siteId:text("site_id").references(()=>customerSites.id),invoiceDate:text("invoice_date"),dueDate:text("due_date"),billingAddress:text("billing_address").notNull(),shippingAddress:text("shipping_address"),customerGstin:text("customer_gstin"),placeOfSupply:text("place_of_supply").notNull(),placeOfSupplyCode:text("place_of_supply_code").notNull(),supplyType:text("supply_type").notNull(),pricingMode:text("pricing_mode").notNull().default("exclusive"),subtotal:real("subtotal").notNull(),discountTotal:real("discount_total").notNull().default(0),taxableTotal:real("taxable_total").notNull(),cgstTotal:real("cgst_total").notNull().default(0),sgstTotal:real("sgst_total").notNull().default(0),igstTotal:real("igst_total").notNull().default(0),roundOff:real("round_off").notNull().default(0),grandTotal:real("grand_total").notNull(),amountWords:text("amount_words").notNull(),paymentTerms:text("payment_terms"),bankDetails:text("bank_details",{mode:"json"}),companySnapshot:text("company_snapshot",{mode:"json"}).notNull(),snapshot:text("snapshot",{mode:"json"}).notNull(),pdfKey:text("pdf_key"),status:text("status").notNull().default("Draft"),lockedAt:text("locked_at"),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull(),cancelledAt:text("cancelled_at"),cancelReason:text("cancel_reason")});
export const taxInvoiceItems=sqliteTable("tax_invoice_items",{id:text("id").primaryKey(),invoiceId:text("invoice_id").notNull().references(()=>taxInvoices.id),description:text("description").notNull(),sku:text("sku"),hsnSac:text("hsn_sac").notNull(),uqc:text("uqc").notNull(),quantity:real("quantity").notNull(),rate:real("rate").notNull(),discountRate:real("discount_rate").notNull().default(0),discountAmount:real("discount_amount").notNull().default(0),taxableValue:real("taxable_value").notNull(),gstRate:real("gst_rate").notNull(),cgstAmount:real("cgst_amount").notNull().default(0),sgstAmount:real("sgst_amount").notNull().default(0),igstAmount:real("igst_amount").notNull().default(0),total:real("total").notNull(),sortOrder:integer("sort_order").notNull().default(0)});
export const invoicePayments=sqliteTable("invoice_payments",{id:text("id").primaryKey(),invoiceId:text("invoice_id").notNull().references(()=>taxInvoices.id),date:text("date").notNull(),amount:real("amount").notNull(),mode:text("mode").notNull(),reference:text("reference").notNull(),notes:text("notes"),receivedBy:text("received_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull()});
export const taxAdjustmentNotes=sqliteTable("tax_adjustment_notes",{id:text("id").primaryKey(),number:text("number").notNull().unique(),invoiceId:text("invoice_id").notNull().references(()=>taxInvoices.id),type:text("type",{enum:["Credit","Debit"]}).notNull(),date:text("date").notNull(),reason:text("reason").notNull(),taxableValue:real("taxable_value").notNull(),cgst:real("cgst").notNull().default(0),sgst:real("sgst").notNull().default(0),igst:real("igst").notNull().default(0),total:real("total").notNull(),snapshot:text("snapshot",{mode:"json"}).notNull(),pdfKey:text("pdf_key"),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull()});
export const leadFollowups=sqliteTable("lead_followups",{id:text("id").primaryKey(),leadId:text("lead_id").notNull().references(()=>leads.id),scheduledAt:text("scheduled_at").notNull(),assignedTo:text("assigned_to").notNull().references(()=>users.id),actionType:text("action_type").notNull(),status:text("status").notNull().default("Upcoming"),outcome:text("outcome"),discussionNote:text("discussion_note"),nextAction:text("next_action"),nextFollowupAt:text("next_followup_at"),updatedStage:text("updated_stage"),completedAt:text("completed_at"),cancelReason:text("cancel_reason"),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const siteVisits=sqliteTable("site_visits",{id:text("id").primaryKey(),leadId:text("lead_id").notNull().references(()=>leads.id),scheduledAt:text("scheduled_at").notNull(),assignedTo:text("assigned_to").notNull().references(()=>users.id),status:text("status").notNull().default("Scheduled"),mapsUrl:text("maps_url"),visitNotes:text("visit_notes"),requirementConfirmation:text("requirement_confirmation"),budgetConfirmation:text("budget_confirmation"),expectedQuoteDate:text("expected_quote_date"),nextAction:text("next_action"),nextFollowupAt:text("next_followup_at"),survey:text("survey",{mode:"json"}),completedAt:text("completed_at"),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const customerContacts=sqliteTable("customer_contacts",{id:text("id").primaryKey(),customerId:integer("customer_id").notNull().references(()=>customers.id),name:text("name").notNull(),designation:text("designation"),phone:text("phone").notNull(),whatsapp:text("whatsapp"),email:text("email"),primary:integer("primary_contact",{mode:"boolean"}).notNull().default(false),notes:text("notes"),active:integer("active",{mode:"boolean"}).notNull().default(true),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const customerNotes=sqliteTable("customer_notes",{id:text("id").primaryKey(),customerId:integer("customer_id").notNull().references(()=>customers.id),siteId:text("site_id").references(()=>customerSites.id),content:text("content").notNull(),private:integer("private",{mode:"boolean"}).notNull().default(true),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const projectTeam=sqliteTable("project_team",{id:text("id").primaryKey(),projectId:text("project_id").notNull().references(()=>projects.id),userId:text("user_id").notNull().references(()=>users.id),role:text("role").notNull(),active:integer("active",{mode:"boolean"}).notNull().default(true),assignedAt:text("assigned_at").notNull()});
export const projectMilestones=sqliteTable("project_milestones",{id:text("id").primaryKey(),projectId:text("project_id").notNull().references(()=>projects.id),name:text("name").notNull(),dueCondition:text("due_condition"),dueDate:text("due_date"),amount:real("amount").notNull(),received:real("received").notNull().default(0),status:text("status").notNull().default("Pending"),sortOrder:integer("sort_order").notNull().default(0)});
export const scopeVariations=sqliteTable("scope_variations",{id:text("id").primaryKey(),projectId:text("project_id").notNull().references(()=>projects.id),reason:text("reason").notNull(),valueImpact:real("value_impact").notNull(),paymentImpact:text("payment_impact"),status:text("status").notNull().default("Pending Approval"),quotationRevision:integer("quotation_revision"),snapshot:text("snapshot",{mode:"json"}),createdBy:text("created_by").notNull().references(()=>users.id),approvedBy:text("approved_by").references(()=>users.id),createdAt:text("created_at").notNull(),approvedAt:text("approved_at")});

// Authoritative Item Master. The legacy products/variants tables remain in place
// so historic quotation snapshots and existing integrations are never rewritten.
export const itemCategories=sqliteTable("item_categories",{id:text("id").primaryKey(),name:text("name").notNull().unique(),code:text("code").notNull().unique(),active:integer("active",{mode:"boolean"}).notNull().default(true),sortOrder:integer("sort_order").notNull().default(0),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const itemSubcategories=sqliteTable("item_subcategories",{id:text("id").primaryKey(),categoryId:text("category_id").notNull().references(()=>itemCategories.id),name:text("name").notNull(),code:text("code").notNull(),active:integer("active",{mode:"boolean"}).notNull().default(true),sortOrder:integer("sort_order").notNull().default(0),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const itemBrands=sqliteTable("item_brands",{id:text("id").primaryKey(),name:text("name").notNull().unique(),brandType:text("brand_type").notNull().default("Customer-facing"),active:integer("active",{mode:"boolean"}).notNull().default(true),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const itemSuppliers=sqliteTable("item_suppliers",{id:text("id").primaryKey(),name:text("name").notNull().unique(),code:text("code").notNull().unique(),gstin:text("gstin"),contact:text("contact"),email:text("email"),active:integer("active",{mode:"boolean"}).notNull().default(true),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const warrantyTemplates=sqliteTable("warranty_templates",{id:text("id").primaryKey(),name:text("name").notNull().unique(),customerText:text("customer_text").notNull(),durationMonths:integer("duration_months"),replacementMonths:integer("replacement_months"),terms:text("terms"),active:integer("active",{mode:"boolean"}).notNull().default(true),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const itemTaxCodes=sqliteTable("item_tax_codes",{id:text("id").primaryKey(),hsnSac:text("hsn_sac").notNull(),description:text("description"),gstRate:real("gst_rate").notNull(),unitCode:text("unit_code"),active:integer("active",{mode:"boolean"}).notNull().default(true),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const baseProducts=sqliteTable("base_products",{id:text("id").primaryKey(),internalCode:text("internal_code").notNull().unique(),procurementName:text("procurement_name").notNull(),customerName:text("customer_name").notNull(),categoryId:text("category_id").references(()=>itemCategories.id),subcategoryId:text("subcategory_id").references(()=>itemSubcategories.id),customerBrandId:text("customer_brand_id").references(()=>itemBrands.id),preferredSupplierId:text("preferred_supplier_id").references(()=>itemSuppliers.id),series:text("series"),description:text("description"),internalNotes:text("internal_notes"),unit:text("unit").notNull().default("Nos"),pricingMethod:text("pricing_method").notNull().default("Fixed variant price"),measurementUnit:text("measurement_unit"),warrantyTemplateId:text("warranty_template_id").references(()=>warrantyTemplates.id),taxCodeId:text("tax_code_id").references(()=>itemTaxCodes.id),availability:text("availability").notNull().default("Available"),reviewStatus:text("review_status").notNull().default("Imported"),active:integer("active",{mode:"boolean"}).notNull().default(false),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const productConfigurations=sqliteTable("product_configurations",{id:text("id").primaryKey(),baseProductId:text("base_product_id").notNull().references(()=>baseProducts.id),configurationCode:text("configuration_code").notNull(),moduleSize:text("module_size"),lightSwitches:integer("light_switches"),switches6a:integer("switches_6a"),switches16a:integer("switches_16a"),fanControls:integer("fan_controls"),curtains:integer("curtains"),sockets:integer("sockets"),usbSocket:integer("usb_socket",{mode:"boolean"}),scenes:integer("scenes"),dimmerType:text("dimmer_type"),doorbellControl:integer("doorbell_control",{mode:"boolean"}),knobControl:integer("knob_control",{mode:"boolean"}),loadRating:text("load_rating"),layoutCode:text("layout_code"),fixedTechnology:text("fixed_technology"),specifications:text("specifications",{mode:"json"}),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const sellableVariants=sqliteTable("sellable_variants",{id:text("id").primaryKey(),baseProductId:text("base_product_id").notNull().references(()=>baseProducts.id),configurationId:text("configuration_id").references(()=>productConfigurations.id),internalItemId:text("internal_item_id").notNull().unique(),customerName:text("customer_name"),technology:text("technology"),material:text("material"),finish:text("finish"),panelColour:text("panel_colour"),frameColour:text("frame_colour"),availability:text("availability").notNull().default("Available"),sellingPrice:real("selling_price"),sellingMethod:text("selling_method").notNull().default("Manual fixed selling price"),markupPercent:real("markup_percent"),targetMarginPercent:real("target_margin_percent"),warrantyTemplateId:text("warranty_template_id").references(()=>warrantyTemplates.id),taxCodeId:text("tax_code_id").references(()=>itemTaxCodes.id),reviewStatus:text("review_status").notNull().default("Imported"),active:integer("active",{mode:"boolean"}).notNull().default(false),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const variantAttributes=sqliteTable("variant_attributes",{id:text("id").primaryKey(),name:text("name").notNull().unique(),label:text("label").notNull(),dataType:text("data_type").notNull().default("text"),applicableCategories:text("applicable_categories",{mode:"json"}),active:integer("active",{mode:"boolean"}).notNull().default(true)});
export const variantAttributeValues=sqliteTable("variant_attribute_values",{id:text("id").primaryKey(),variantId:text("variant_id").notNull().references(()=>sellableVariants.id),attributeId:text("attribute_id").notNull().references(()=>variantAttributes.id),valueText:text("value_text"),valueNumber:real("value_number"),valueBoolean:integer("value_boolean",{mode:"boolean"})});
export const customerBrandMappings=sqliteTable("customer_brand_mappings",{id:text("id").primaryKey(),baseProductId:text("base_product_id").notNull().references(()=>baseProducts.id),supplierId:text("supplier_id").references(()=>itemSuppliers.id),supplierModel:text("supplier_model"),brandId:text("brand_id").references(()=>itemBrands.id),customerName:text("customer_name").notNull(),visibility:text("visibility").notNull().default("Customer-facing"),approvedBy:text("approved_by").references(()=>users.id),approvedAt:text("approved_at"),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const supplierPriceBooks=sqliteTable("supplier_price_books",{id:text("id").primaryKey(),supplierId:text("supplier_id").notNull().references(()=>itemSuppliers.id),name:text("name").notNull(),version:text("version").notNull(),effectiveDate:text("effective_date").notNull(),gstStatus:text("gst_status").notNull(),defaultTier:text("default_tier").notNull().default("Distributor"),sourceFile:text("source_file").notNull(),status:text("status").notNull().default("Imported"),importedAt:text("imported_at").notNull(),createdBy:text("created_by").references(()=>users.id)});
export const supplierItems=sqliteTable("supplier_items",{id:text("id").primaryKey(),supplierId:text("supplier_id").notNull().references(()=>itemSuppliers.id),priceBookId:text("price_book_id").notNull().references(()=>supplierPriceBooks.id),variantId:text("variant_id").references(()=>sellableVariants.id),supplierProductName:text("supplier_product_name").notNull(),supplierModel:text("supplier_model"),sourceListPrice:real("source_list_price"),discountPercent:real("discount_percent"),netBuyingPrice:real("net_buying_price"),currency:text("currency").notNull().default("INR"),gstStatus:text("gst_status").notNull(),sourceSheet:text("source_sheet"),sourcePage:integer("source_page"),sourceRow:integer("source_row"),sourceData:text("source_data",{mode:"json"}),reviewStatus:text("review_status").notNull().default("Imported"),importedAt:text("imported_at").notNull()});
export const quantityPriceTiers=sqliteTable("quantity_price_tiers",{id:text("id").primaryKey(),supplierItemId:text("supplier_item_id").notNull().references(()=>supplierItems.id),name:text("name").notNull(),minQuantity:real("min_quantity").notNull(),maxQuantity:real("max_quantity"),unitPrice:real("unit_price").notNull(),isDefault:integer("is_default",{mode:"boolean"}).notNull().default(false),createdAt:text("created_at").notNull()});
export const itemPriceModifiers=sqliteTable("item_price_modifiers",{id:text("id").primaryKey(),baseProductId:text("base_product_id").notNull().references(()=>baseProducts.id),variantId:text("variant_id").references(()=>sellableVariants.id),name:text("name").notNull(),modifierType:text("modifier_type").notNull(),amount:real("amount").notNull(),conditions:text("conditions",{mode:"json"}),customerVisible:integer("customer_visible",{mode:"boolean"}).notNull().default(false),active:integer("active",{mode:"boolean"}).notNull().default(true),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const purchaseCostHistory=sqliteTable("purchase_cost_history",{id:text("id").primaryKey(),variantId:text("variant_id").notNull().references(()=>sellableVariants.id),supplierItemId:text("supplier_item_id").references(()=>supplierItems.id),priceBookId:text("price_book_id").references(()=>supplierPriceBooks.id),cost:real("cost").notNull(),tierName:text("tier_name"),effectiveDate:text("effective_date").notNull(),recordedAt:text("recorded_at").notNull(),recordedBy:text("recorded_by").references(()=>users.id)});
export const sellingPriceHistory=sqliteTable("selling_price_history",{id:text("id").primaryKey(),variantId:text("variant_id").notNull().references(()=>sellableVariants.id),price:real("price").notNull(),method:text("method").notNull(),effectiveDate:text("effective_date").notNull(),customerId:integer("customer_id").references(()=>customers.id),projectId:text("project_id").references(()=>projects.id),approvedBy:text("approved_by").references(()=>users.id),createdAt:text("created_at").notNull()});
export const productMedia=sqliteTable("product_media",{id:text("id").primaryKey(),baseProductId:text("base_product_id").references(()=>baseProducts.id),variantId:text("variant_id").references(()=>sellableVariants.id),supplierItemId:text("supplier_item_id").references(()=>supplierItems.id),kind:text("kind").notNull(),fileKey:text("file_key").notNull(),source:text("source").notNull(),reviewStatus:text("review_status").notNull().default("Needs Review"),reviewIssue:text("review_issue"),customerApproved:integer("customer_approved",{mode:"boolean"}).notNull().default(false),sortOrder:integer("sort_order").notNull().default(0),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()});
export const bundleComponents=sqliteTable("bundle_components",{id:text("id").primaryKey(),bundleVariantId:text("bundle_variant_id").notNull().references(()=>sellableVariants.id),componentVariantId:text("component_variant_id").notNull().references(()=>sellableVariants.id),quantity:real("quantity").notNull().default(1),required:integer("required",{mode:"boolean"}).notNull().default(true),customerVisible:integer("customer_visible",{mode:"boolean"}).notNull().default(true)});
export const compatibleAccessories=sqliteTable("compatible_accessories",{id:text("id").primaryKey(),baseProductId:text("base_product_id").notNull().references(()=>baseProducts.id),accessoryVariantId:text("accessory_variant_id").notNull().references(()=>sellableVariants.id),relationshipType:text("relationship_type").notNull(),requiredForProcurement:integer("required_for_procurement",{mode:"boolean"}).notNull().default(false),customerVisibility:text("customer_visibility").notNull().default("Separate"),notes:text("notes")});
export const itemImportJobs=sqliteTable("item_import_jobs",{id:text("id").primaryKey(),supplierId:text("supplier_id").references(()=>itemSuppliers.id),sourceFile:text("source_file").notNull(),sourceHash:text("source_hash"),status:text("status").notNull().default("Imported"),summary:text("summary",{mode:"json"}),startedAt:text("started_at").notNull(),completedAt:text("completed_at"),createdBy:text("created_by").references(()=>users.id),approvedBy:text("approved_by").references(()=>users.id),approvedAt:text("approved_at")});
export const itemImportErrors=sqliteTable("item_import_errors",{id:text("id").primaryKey(),jobId:text("job_id").notNull().references(()=>itemImportJobs.id),severity:text("severity").notNull(),code:text("code").notNull(),message:text("message").notNull(),sourceSheet:text("source_sheet"),sourcePage:integer("source_page"),sourceRow:integer("source_row"),sourceData:text("source_data",{mode:"json"}),resolved:integer("resolved",{mode:"boolean"}).notNull().default(false),resolvedBy:text("resolved_by").references(()=>users.id),resolvedAt:text("resolved_at")});
export const itemAuditHistory=sqliteTable("item_audit_history",{id:text("id").primaryKey(),baseProductId:text("base_product_id").references(()=>baseProducts.id),variantId:text("variant_id").references(()=>sellableVariants.id),action:text("action").notNull(),beforeSnapshot:text("before_snapshot",{mode:"json"}),afterSnapshot:text("after_snapshot",{mode:"json"}),createdBy:text("created_by").references(()=>users.id),createdAt:text("created_at").notNull()});

// Technical Academy / Training & Experiments Tables
export const trainingTasks = sqliteTable("training_tasks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  slug: text("slug").notNull(),
  category: text("category").notNull(),
  difficulty: text("difficulty").notNull().default("Intermediate"),
  estimatedHours: real("estimated_hours").default(4),
  objective: text("objective").notNull(),
  description: text("description").notNull(),
  instructions: text("instructions").notNull(),
  submissionRequirements: text("submission_requirements").notNull(),
  isMandatory: integer("is_mandatory", { mode: "boolean" }).notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  version: integer("version").notNull().default(1),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdBy: text("created_by").references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const trainingChecklistItems = sqliteTable("training_checklist_items", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => trainingTasks.id),
  stepNumber: integer("step_number").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  isMandatory: integer("is_mandatory", { mode: "boolean" }).notNull().default(true),
});

export const trainingAssignments = sqliteTable("training_assignments", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => trainingTasks.id),
  userId: text("user_id").notNull().references(() => users.id),
  assignedBy: text("assigned_by").references(() => users.id),
  assignedAt: text("assigned_at").notNull(),
  dueAt: text("due_at").notNull(),
  status: text("status").notNull().default("Not Started"),
  progressPercent: integer("progress_percent").notNull().default(0),
  taskVersion: integer("task_version").notNull().default(1),
  startedAt: text("started_at"),
  lastSubmittedAt: text("last_submitted_at"),
  completedAt: text("completed_at"),
  approvedAt: text("approved_at"),
  approvedBy: text("approved_by").references(() => users.id),
  adminFeedback: text("admin_feedback"),
  employeeNotes: text("employee_notes"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const trainingChecklistProgress = sqliteTable("training_checklist_progress", {
  id: text("id").primaryKey(),
  assignmentId: text("assignment_id").notNull().references(() => trainingAssignments.id),
  checklistItemId: text("checklist_item_id").notNull().references(() => trainingChecklistItems.id),
  completed: integer("completed", { mode: "boolean" }).notNull().default(false),
  completedAt: text("completed_at"),
});

export const trainingSubmissions = sqliteTable("training_submissions", {
  id: text("id").primaryKey(),
  assignmentId: text("assignment_id").notNull().references(() => trainingAssignments.id),
  submissionNumber: integer("submission_number").notNull().default(1),
  notes: text("notes"),
  demoUrl: text("demo_url"),
  status: text("status").notNull().default("Submitted"),
  adminFeedback: text("admin_feedback"),
  submittedAt: text("submitted_at").notNull(),
  reviewedAt: text("reviewed_at"),
  reviewedBy: text("reviewed_by").references(() => users.id),
});

export const trainingSubmissionAttachments = sqliteTable("training_submission_attachments", {
  id: text("id").primaryKey(),
  submissionId: text("submission_id").references(() => trainingSubmissions.id),
  assignmentId: text("assignment_id").notNull().references(() => trainingAssignments.id),
  kind: text("kind").notNull().default("Evidence"),
  fileKey: text("file_key").notNull(),
  fileName: text("file_name").notNull(),
  fileType: text("file_type").notNull(),
  fileSize: integer("file_size").notNull(),
  uploadedBy: text("uploaded_by").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const trainingChallenges = sqliteTable("training_challenges", {
  id: text("id").primaryKey(),
  taskId: text("task_id").references(() => trainingTasks.id),
  assignmentId: text("assignment_id").references(() => trainingAssignments.id),
  userId: text("user_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  description: text("description").notNull(),
  productModel: text("product_model").notNull(),
  category: text("category").notNull(),
  severity: text("severity").notNull().default("Medium"),
  stepsAttempted: text("steps_attempted").notNull(),
  expectedBehavior: text("expected_behavior").notNull(),
  actualBehavior: text("actual_behavior").notNull(),
  status: text("status").notNull().default("Open"),
  assignedInvestigatorId: text("assigned_investigator_id").references(() => users.id),
  resolutionSummary: text("resolution_summary"),
  resolvedAt: text("resolved_at"),
  resolvedBy: text("resolved_by").references(() => users.id),
  kbArticleId: text("kb_article_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const trainingChallengeComments = sqliteTable("training_challenge_comments", {
  id: text("id").primaryKey(),
  challengeId: text("challenge_id").notNull().references(() => trainingChallenges.id),
  userId: text("user_id").notNull().references(() => users.id),
  commentType: text("comment_type").notNull().default("Comment"),
  content: text("content").notNull(),
  createdAt: text("created_at").notNull(),
});

export const trainingChallengeAttachments = sqliteTable("training_challenge_attachments", {
  id: text("id").primaryKey(),
  challengeId: text("challenge_id").notNull().references(() => trainingChallenges.id),
  fileKey: text("file_key").notNull(),
  fileName: text("file_name").notNull(),
  fileType: text("file_type").notNull(),
  fileSize: integer("file_size").notNull(),
  uploadedBy: text("uploaded_by").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const trainingKbArticles = sqliteTable("training_kb_articles", {
  id: text("id").primaryKey(),
  challengeId: text("challenge_id").references(() => trainingChallenges.id),
  title: text("title").notNull(),
  category: text("category").notNull(),
  productModel: text("product_model").notNull(),
  symptom: text("symptom").notNull(),
  rootCause: text("root_cause").notNull(),
  solution: text("solution").notNull(),
  prevention: text("prevention").notNull(),
  tags: text("tags"),
  views: integer("views").notNull().default(0),
  helpfulCount: integer("helpful_count").notNull().default(0),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const trainingStatusHistory = sqliteTable("training_status_history", {
  id: text("id").primaryKey(),
  assignmentId: text("assignment_id").notNull().references(() => trainingAssignments.id),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  changedBy: text("changed_by").notNull().references(() => users.id),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
});

// Employee Attendance Management Tables
export const attendance = sqliteTable("attendance", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull().references(() => users.id),
  attendanceDate: text("attendance_date").notNull(),
  checkInTime: text("check_in_time"),
  checkOutTime: text("check_out_time"),
  checkInLatitude: real("check_in_latitude"),
  checkInLongitude: real("check_in_longitude"),
  checkOutLatitude: real("check_out_latitude"),
  checkOutLongitude: real("check_out_longitude"),
  checkInDistanceMeters: real("check_in_distance_meters"),
  checkOutDistanceMeters: real("check_out_distance_meters"),
  totalWorkingMinutes: integer("total_working_minutes").default(0),
  status: text("status").notNull().default("Incomplete"),
  lateMinutes: integer("late_minutes").default(0),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const attendanceHolidays = sqliteTable("attendance_holidays", {
  id: text("id").primaryKey(),
  date: text("date").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: text("created_at").notNull(),
});

// Technical Knowledge Base Tables
export const kbDeviceCategories = sqliteTable("kb_device_categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  icon: text("icon"),
  sortOrder: integer("sort_order").default(0),
  active: integer("active", { mode: "boolean" }).default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const kbDevices = sqliteTable("kb_devices", {
  id: text("id").primaryKey(),
  categoryId: text("category_id").notNull().references(() => kbDeviceCategories.id),
  categoryName: text("category_name").notNull(),
  name: text("name").notNull(),
  modelNumber: text("model_number").notNull(),
  manufacturer: text("manufacturer").notNull().default("Techomie"),
  imageUrl: text("image_url"),
  description: text("description"),
  specifications: text("specifications"),
  safetyPrecautions: text("safety_precautions"),
  connectionDetails: text("connection_details"),
  pdfManualUrl: text("pdf_manual_url"),
  pdfManualName: text("pdf_manual_name"),
  wiringDiagramUrl: text("wiring_diagram_url"),
  wiringDiagramName: text("wiring_diagram_name"),
  qrCodeData: text("qr_code_data"),
  status: text("status").notNull().default("Active"),
  createdBy: text("created_by").references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const kbInstallationGuides = sqliteTable("kb_installation_guides", {
  id: text("id").primaryKey(),
  deviceId: text("device_id").references(() => kbDevices.id),
  deviceCategory: text("device_category").notNull(),
  deviceModel: text("device_model").notNull(),
  title: text("title").notNull(),
  estimatedTimeMinutes: integer("estimated_time_minutes").default(30),
  requiredTools: text("required_tools"),
  requiredMaterials: text("required_materials"),
  prerequisites: text("prerequisites"),
  safetyPrecautions: text("safety_precautions"),
  wiringDiagramUrl: text("wiring_diagram_url"),
  configurationInstructions: text("configuration_instructions"),
  appPairingProcedure: text("app_pairing_procedure"),
  commonMistakes: text("common_mistakes"),
  handoverProcedure: text("handover_procedure"),
  testingChecklist: text("testing_checklist"),
  version: integer("version").default(1),
  published: integer("published", { mode: "boolean" }).default(true),
  createdBy: text("created_by").references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const kbInstallationSteps = sqliteTable("kb_installation_steps", {
  id: text("id").primaryKey(),
  guideId: text("guide_id").notNull().references(() => kbInstallationGuides.id),
  stepNumber: integer("step_number").notNull(),
  title: text("title").notNull(),
  instructions: text("instructions").notNull(),
  imageUrl: text("image_url"),
  videoUrl: text("video_url"),
  importantNotes: text("important_notes"),
  warningMessage: text("warning_message"),
  sortOrder: integer("sort_order").notNull(),
});

export const kbTroubleshootingArticles = sqliteTable("kb_troubleshooting_articles", {
  id: text("id").primaryKey(),
  deviceId: text("device_id").references(() => kbDevices.id),
  deviceCategory: text("device_category").notNull(),
  deviceModel: text("device_model").notNull(),
  title: text("title").notNull(),
  symptoms: text("symptoms").notNull(),
  possibleCauses: text("possible_causes").notNull(),
  diagnosticProcedure: text("diagnostic_procedure").notNull(),
  solution: text("solution").notNull(),
  requiredTools: text("required_tools"),
  precautions: text("precautions"),
  referenceImageUrl: text("reference_image_url"),
  escalationInstructions: text("escalation_instructions"),
  severity: text("severity").notNull().default("Medium"),
  errorCodes: text("error_codes"),
  tags: text("tags"),
  published: integer("published", { mode: "boolean" }).default(true),
  views: integer("views").default(0),
  helpfulCount: integer("helpful_count").default(0),
  notHelpfulCount: integer("not_helpful_count").default(0),
  submissionId: text("submission_id"),
  createdBy: text("created_by").references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const kbSubmissions = sqliteTable("kb_submissions", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull().references(() => users.id),
  employeeName: text("employee_name").notNull(),
  title: text("title").notNull(),
  deviceCategory: text("device_category").notNull(),
  deviceModel: text("device_model").notNull(),
  deviceId: text("device_id").references(() => kbDevices.id),
  projectCustomerRef: text("project_customer_ref"),
  problemDescription: text("problem_description").notNull(),
  symptoms: text("symptoms").notNull(),
  possibleCause: text("possible_cause"),
  troubleshootingSteps: text("troubleshooting_steps"),
  finalSolution: text("final_solution").notNull(),
  toolsMaterials: text("tools_materials"),
  mediaUrls: text("media_urls"),
  additionalNotes: text("additional_notes"),
  status: text("status").notNull().default("Submitted"),
  adminNotes: text("admin_notes"),
  rejectionReason: text("rejection_reason"),
  reviewedBy: text("reviewed_by").references(() => users.id),
  reviewedAt: text("reviewed_at"),
  publishedArticleId: text("published_article_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const kbFeedback = sqliteTable("kb_feedback", {
  id: text("id").primaryKey(),
  articleType: text("article_type").notNull(),
  articleId: text("article_id").notNull(),
  articleTitle: text("article_title").notNull(),
  isHelpful: integer("is_helpful", { mode: "boolean" }).notNull(),
  feedbackText: text("feedback_text"),
  submittedBy: text("submitted_by").notNull().references(() => users.id),
  submittedByName: text("submitted_by_name").notNull(),
  reviewedByAdmin: integer("reviewed_by_admin", { mode: "boolean" }).default(false),
  createdAt: text("created_at").notNull(),
});

export const kbAuditLogs = sqliteTable("kb_audit_logs", {
  id: text("id").primaryKey(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  action: text("action").notNull(),
  userId: text("user_id").notNull().references(() => users.id),
  userName: text("user_name").notNull(),
  details: text("details"),
  createdAt: text("created_at").notNull(),
});

export const kbGuideVersions = sqliteTable("kb_guide_versions", {
  id: text("id").primaryKey(),
  guideId: text("guide_id").notNull().references(() => kbInstallationGuides.id),
  versionNumber: integer("version_number").notNull(),
  title: text("title").notNull(),
  contentSnapshot: text("content_snapshot").notNull(),
  changedBy: text("changed_by").notNull().references(() => users.id),
  changeSummary: text("change_summary"),
  createdAt: text("created_at").notNull(),
});

export const dealerInvoiceSequences = sqliteTable("dealer_invoice_sequences", {
  dealerId: text("dealer_id").notNull().references(() => users.id),
  financialYear: text("financial_year").notNull(),
  lastNumber: integer("last_number").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

export const dealerPriceOverrides = sqliteTable("dealer_price_overrides", {
  id: text("id").primaryKey(),
  dealerId: text("dealer_id").notNull().references(() => users.id),
  variantId: text("variant_id").notNull(),
  overridePrice: real("override_price").notNull(),
  notes: text("notes"),
  updatedAt: text("updated_at").notNull(),
});

