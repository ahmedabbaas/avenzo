import Image from "next/image";
import "./avenzo-loading.css";

export default function AvenzoLoading({label="Loading AVENZO"}:{label?:string}) {
  return <div className="avenzo-loading" role="status" aria-label={label}>
    <span className="avenzo-loading-mark" aria-hidden="true">
      <Image src="/avenzo-logo-premium.png" alt="" width={30} height={30} priority/>
    </span>
  </div>;
}
