// ==========================================
// MEMBER C - FRIDAY ORB (brand + AI status)
// ==========================================
//
// Pure CSS sphere with two rotating rings, inspired by the
// Friday desktop assistant: cyan = idle, orange = working.
//
// <FridayOrb size={32} />                 idle
// <FridayOrb size={72} active label="Thinking" />

import "./ui.css";

export default function FridayOrb({ size = 32, active = false, label }) {
    return (
        <span
            className={`friday-orb ${active ? "is-active" : ""}`}
            style={{ "--orb-size": `${size}px` }}
            role={label ? "img" : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
        >
            <span className="friday-orb-ring ring-outer" />
            <span className="friday-orb-ring ring-inner" />
            <span className="friday-orb-core" />
        </span>
    );
}
