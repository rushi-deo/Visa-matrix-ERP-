import { asyncHandler, RequestValidationError } from "../core/errors.js";
import { sendCreated } from "../core/response.js";
import { createInvoice } from "../services/invoice.service.js";
import { generatePricedInvoiceRecord } from "../modules/invoices/invoice.service.js";
import { generateInvoicePdf } from "../utils/generateInvoicePdf.js";

export const generateInvoice = async (req, res) => {
  try {
    const { country, visaType } = req.body;
    const invoice = await generatePricedInvoiceRecord({ country, visaType }, req.auth);

    const pdf = await generateInvoicePdf(invoice);

    return res.json({
      invoice,
      totalAmount: invoice.total_amount,
      pdf: pdf.filePath,
      invoiceId: invoice.id,
    });
  } catch (error) {
    console.error("Error generating invoice:", error);
    return res.status(error.statusCode || 500).json({
      error: error.statusCode && error.statusCode < 500 ? error.message : "Failed to generate invoice",
    });
  }
};

export const createInvoiceController = asyncHandler(async (req, res) => {
  const quotationId = String(req.body?.quotationId ?? req.body?.quotation_id ?? "").trim();

  if (!quotationId) {
    throw new RequestValidationError("quotationId is required.");
  }

  const invoice = await createInvoice(quotationId, req.auth);
  return sendCreated(res, invoice, "Invoice created successfully.");
});
