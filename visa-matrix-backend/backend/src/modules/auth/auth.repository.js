import supabase from "../../config/supabase.js";
import {
  AuthenticationError,
  ExternalServiceError,
  fromSupabaseError,
  NotFoundError,
} from "../../core/errors.js";

const assertProfileActive = (profile) => {
  if (
    profile &&
    (profile.is_active === false ||
      ["inactive", "suspended", "deleted"].includes(profile.status))
  ) {
    throw new AuthenticationError("User account is disabled.");
  }
};

export const signInWithPassword = async ({ email, password }) => {
  let result;

  try {
    result = await supabase.auth.signInWithPassword({ email, password });
  } catch {
    // The Supabase SDK throws for transport failures (DNS, TLS, timeout),
    // rather than returning its normal { data, error } result.
    throw new ExternalServiceError(
      "Authentication service is temporarily unavailable. Please try again later.",
    );
  }

  const { data, error } = result;

  if (error) {
    // Only a credential rejection is safe to present as an invalid login.
    // Network, DNS, project, or provider configuration failures must not be
    // mistaken for a bad password.
    if (error.code === "invalid_credentials") {
      throw new AuthenticationError("Invalid email or password.");
    }

    throw new ExternalServiceError(
      "Authentication service is temporarily unavailable. Please try again later.",
    );
  }

  return data;
};

export const findUserProfileByEmail = async (email) => {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("email", email)
    .maybeSingle();

  if (error) {
    throw fromSupabaseError(error, "Failed to fetch user profile by email.");
  }

  assertProfileActive(data);

  return data;
};

export const findUserProfileById = async (userId) => {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw fromSupabaseError(error, "Failed to fetch user profile.");
  }

  if (!data) {
    throw new NotFoundError("User profile not found.");
  }

  assertProfileActive(data);
  return data;
};
