import { apiFetch } from "./api.js";

const nav = document.querySelector("[data-site-nav]");

if (nav) {
  const guestLinks = nav.querySelectorAll("[data-guest-only]");
  const memberLinks = nav.querySelectorAll("[data-member-only]");
  const userLabel = nav.querySelector("[data-user-label]");
  const logoutButton = nav.querySelector("[data-logout]");

  try {
    const response = await apiFetch("/api/auth/me");
    if (response.ok) {
      const { user } = await response.json();
      for (const link of guestLinks) {
        link.hidden = true;
      }
      for (const link of memberLinks) {
        link.hidden = false;
      }
      userLabel.textContent = user.name || user.username;
      userLabel.hidden = false;
      logoutButton.hidden = false;
    } else if (response.status !== 401) {
      console.error("로그인 상태를 확인하지 못했습니다.", response.status);
    }
  } catch (error) {
    console.error("로그인 상태를 확인하지 못했습니다.", error);
  }

  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    try {
      const response = await apiFetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error(`로그아웃 실패 (HTTP ${response.status})`);
      }
      window.location.assign("./");
    } catch (error) {
      console.error("로그아웃하지 못했습니다.", error);
      logoutButton.disabled = false;
    }
  });
}
