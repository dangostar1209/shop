import { apiFetch } from "./api.js";

const form = document.querySelector("#signup-form");
const usernameInput = document.querySelector("#signup-username");
const checkButton = document.querySelector("#check-username");
const usernameMessage = document.querySelector("#username-message");
const message = document.querySelector("#signup-message");
const submitButton = form.querySelector('button[type="submit"]');
let checkedUsername = "";

usernameInput.addEventListener("input", () => {
  checkedUsername = "";
  usernameMessage.textContent = "";
});

checkButton.addEventListener("click", async () => {
  const username = usernameInput.value.trim();
  usernameMessage.textContent = "아이디를 확인하고 있습니다.";
  checkButton.disabled = true;
  try {
    const response = await apiFetch("/api/auth/check-username", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "아이디를 확인하지 못했습니다.");
    }
    checkedUsername = result.available ? username : "";
    usernameMessage.textContent = result.available
      ? "사용할 수 있는 아이디입니다."
      : "이미 사용 중인 아이디입니다.";
  } catch (error) {
    usernameMessage.textContent = error.message || "아이디를 확인하지 못했습니다.";
  } finally {
    checkButton.disabled = false;
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const username = usernameInput.value.trim();
  const password = form.elements.password.value;
  if (checkedUsername !== username) {
    message.textContent = "먼저 아이디 중복 확인을 해 주세요.";
    return;
  }
  if (password !== form.elements.passwordConfirm.value) {
    message.textContent = "비밀번호가 서로 다릅니다.";
    return;
  }

  submitButton.disabled = true;
  message.textContent = "회원가입을 처리하고 있습니다.";
  try {
    const response = await apiFetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || `회원가입 실패 (HTTP ${response.status})`);
    }
    window.location.assign("./mypage.html");
  } catch (error) {
    message.textContent = error.message || "회원가입을 완료하지 못했습니다.";
  } finally {
    submitButton.disabled = false;
  }
});
