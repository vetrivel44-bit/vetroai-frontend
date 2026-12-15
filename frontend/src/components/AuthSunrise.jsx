import React, { memo } from "react";

/**
 * The sign-in hero's sunrise: a soft sun rising behind three rolling hills,
 * kept to the bottom of the panel so it never sits behind the text (the
 * pixel scene it replaces covered the headline on laptop screens). The
 * footer sits on the dark front hill. Styles in auth/AuthFormPro.css.
 */
const AuthSunrise = memo(function AuthSunrise() {
  return (
    <div className="ahs-art" aria-hidden="true">
      <span className="ahs-sun" />
      <svg className="ahs-hills" viewBox="0 0 1200 300" preserveAspectRatio="none">
        <path d="M0 128 C 160 92, 300 100, 430 118 S 720 76, 880 98 S 1110 128, 1200 108 L1200 300 L0 300 Z" fill="#EBC7A8" />
        <path d="M0 170 C 140 144, 290 140, 420 156 S 690 132, 860 150 S 1080 174, 1200 156 L1200 300 L0 300 Z" fill="#C9896A" />
        <path d="M0 204 C 180 190, 360 194, 540 202 S 860 188, 1020 196 S 1150 206, 1200 200 L1200 300 L0 300 Z" fill="#2E2621" />
      </svg>
    </div>
  );
});

export default AuthSunrise;
