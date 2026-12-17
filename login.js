import { apiFetch } from "./api.js";

const form = document.querySelector("#login-form");
const message = document.querySelector("#login-message");
const submitButton = form.querySelector('button[type="submit"]');

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  submitButton.disabled = true;
  message.textContent = "로그인하고 있습니다.";

  try {
    const response = await apiFetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: form.elements.username.value,
        password: form.elements.password.value,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || `로그인 실패 (HTTP ${response.status})`);
    }
    window.location.assign("./mypage.html");
  } catch (error) {
    message.textContent = error.message || "로그인하지 못했습니다.";
  } finally {
    submitButton.disabled = false;
  }
});
