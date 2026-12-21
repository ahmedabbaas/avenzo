import type { CSSProperties } from "react";

export type PasswordMotionState = "idle" | "typing" | "weak" | "ready" | "rejected";

export default function AccessPasswordMotion({state, count, epoch}: {
  state: PasswordMotionState;
  count: number;
  epoch: number;
}) {
  const sag = state === "weak" || state === "rejected" ? Math.min(31, 11 + count * 1.4) : 0;
  const end = state === "rejected" ? 29 : 3;
  const floor = (t: number) => 3 * (1 - t) ** 2 + 2 * (3 + sag) * t * (1 - t) + end * t ** 2;
  return (
    <div className="access-password-motion" data-motion={state} aria-hidden="true">
      <svg viewBox="0 -9 400 44" preserveAspectRatio="none" focusable="false">
        <path className="access-password-edge" d={`M 0 3 Q 200 ${3 + sag} 400 ${end}`} vectorEffect="non-scaling-stroke"/>
      </svg>
      <div className="access-password-particles" key={epoch}>
        {Array.from({length: Math.min(26,count)}, (_,index) => {
          const progress = .055 + index * .03;
          const style = {
            "--dot-x": `${progress * 100}%`,
            "--dot-y": `${floor(progress) + 4}px`,
            "--dot-delay": `${index * (state === "rejected" ? 12 : 19)}ms`,
          } as CSSProperties;
          return <i key={index} className="access-password-dot" style={style}/>;
        })}
      </div>
      {state === "ready" && <svg className="access-password-check" viewBox="0 0 18 18" focusable="false">
        <path d="m4 9 3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>}
    </div>
  );
}
