const leadService = require("../services/leadService");

class LeadController {
  async getAllLeads(req, res) {
    try {
      const leads = await leadService.getAllLeads();

      res.status(200).json({
        success: true,
        data: leads,
      });
    } catch (error) {
      res.status(error?.statusCode === 503 ? 503 : 500).json({
        success: false,
        message: "Lead data access is unavailable.",
      });
    }
  }

  async getLeadById(req, res) {
    try {
      const lead = await leadService.getLeadById(req.params.id);

      res.status(200).json({
        success: true,
        data: lead,
      });
    } catch (error) {
      res.status(error?.statusCode === 503 ? 503 : 500).json({
        success: false,
        message: "Lead data access is unavailable.",
      });
    }
  }
}

module.exports = new LeadController();