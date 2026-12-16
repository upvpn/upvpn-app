import { useNavigate } from "react-router-dom";
import { toast } from "react-hot-toast";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Copy } from "lucide-react";
import Sheet from "../components/ui/Sheet";

const REFERRAL_MESSAGE =
  "Check out this cool VPN app! https://UpVPN.app\n\nUse promo code UPVPN to unlock a discount.";

// a message to send to a friend: opens as a sheet
function Refer() {
  const navigate = useNavigate();

  const onCopy = async () => {
    try {
      await writeText(REFERRAL_MESSAGE);
      toast.success("Copied to clipboard");
    } catch (e) {
      toast.error("Couldn't copy to clipboard");
    }
  };

  return (
    <Sheet
      title="Refer a Friend"
      width={420}
      onClose={() => navigate("/")}
      footer={
        <button className="btn btn-primary btn-lg w-full" onClick={onCopy}>
          <Copy size={16} strokeWidth={2} />
          Copy Message
        </button>
      }
    >
      <p className="selectable whitespace-pre-line rounded-group bg-group p-4">
        {REFERRAL_MESSAGE}
      </p>
    </Sheet>
  );
}

export default Refer;
