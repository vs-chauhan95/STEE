"use client";

import { useState, useEffect } from "react";
import axios from "axios";

function generateAttemptId() {
  return `ATT-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function getOrCreateAttemptId() {
  try {
    const existing = sessionStorage.getItem("stee_attempt_id");
    if (existing) return existing;
    const id = generateAttemptId();
    sessionStorage.setItem("stee_attempt_id", id);
    return id;
  } catch {
    return generateAttemptId();
  }
}

/**
 * Fetch user data and build watermark config
 * @param {string} userId - User ID to fetch from backend
 * @returns {object} { config, loading, error }
 */
export function useWatermarkConfig(userId) {
  const [config, setConfig] = useState({
    candidateName: "",
    candidateId: userId || "",
    email: "",
    attemptId: "",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!userId) {
      setError("User ID is required");
      setLoading(false);
      return;
    }

    const fetchUserData = async () => {
      try {
        setLoading(true);
        setError(null);

        const res = await axios.get(
          `https://assessment-dsv-backend.onrender.com/users/${userId}`,
        );

        const userData = res.data;

        setConfig({
          candidateName: userData.name || "Candidate",
          candidateId: userId,
          email: userData.email || "",
          attemptId: getOrCreateAttemptId(),
        });

        setLoading(false);
      } catch (err) {
        setError(err.message || "Failed to fetch user data");

        // Fallback config with attemptId even if fetch fails
        setConfig((prev) => ({
          ...prev,
          candidateName: "Candidate",
          candidateId: userId,
          email: "",
          attemptId: getOrCreateAttemptId(),
        }));

        setLoading(false);
      }
    };

    fetchUserData();
  }, [userId]);

  return { config, loading, error };
}
