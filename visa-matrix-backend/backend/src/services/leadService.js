class LeadService {
  unavailable() {
    const error = new Error(
      "Lead data access is disabled until record ownership and tenant isolation are verified.",
    );
    error.statusCode = 503;
    throw error;
  }

  async getAllLeads() {
    return this.unavailable();
  }

  async getLeadById() {
    return this.unavailable();
  }
}

module.exports = new LeadService();
