import { apiRequest } from "../services/api";

// GET ALL COUNTRIES
export const fetchCountries = async () => {
  try {
    const result = await apiRequest("/countries");

    if (!result.success) {
      throw new Error(result.error || "Error fetching countries");
    }

    // API returns: { success: true, data: [...] }
    const payload = result.data?.data ?? result.data;
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.items)) return payload.items;
    throw new Error("The Countries API returned an invalid collection response.");
  } catch (error) {
    console.error("Error fetching countries:", error);
    throw error;
  }
};
