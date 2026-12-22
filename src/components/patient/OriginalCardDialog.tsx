import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { FileImage, Loader2 } from "lucide-react";

const OriginalCardDialog = ({ cardImagePath }: { cardImagePath?: string | null }) => {
  const [open, setOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  if (!cardImagePath) return null;

  const showCard = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.storage
        .from("patient-cards")
        .createSignedUrl(cardImagePath, 60);
      if (error) throw error;
      setImageUrl(data.signedUrl);
      setOpen(true);
    } catch (error) {
      console.error("Could not open original card", error);
      toast({
        title: "Original card unavailable",
        description: "The private card image could not be opened. Check your connection and staff access, then try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={showCard} disabled={loading}>
        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileImage className="mr-2 h-4 w-4" />}
        View original card
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Original patient information card</DialogTitle>
            <DialogDescription>Private staff-only copy attached to this visit. The secure viewing link expires after 60 seconds.</DialogDescription>
          </DialogHeader>
          {imageUrl && <img src={imageUrl} alt="Original patient information card attached to this visit" className="max-h-[70vh] w-full rounded-lg border object-contain" />}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default OriginalCardDialog;
