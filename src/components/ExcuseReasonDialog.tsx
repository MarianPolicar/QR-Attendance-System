import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from './ui/dialog';
import { Button } from './ui/button';
import { Label } from './ui/label';
import { RadioGroup, RadioGroupItem } from './ui/radio-group';
import { Textarea } from './ui/textarea';

interface ExcuseReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string) => void;
  title: string;
  description: string;
  confirmButtonText?: string;
}

export const ExcuseReasonDialog: React.FC<ExcuseReasonDialogProps> = ({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
  confirmButtonText = "Excuse"
}) => {
  const [selectedReason, setSelectedReason] = useState<string>('');
  const [otherReasonText, setOtherReasonText] = useState<string>('');

  const handleConfirm = () => {
    if (!selectedReason) return;
    
    const finalReason = selectedReason === 'Other' ? otherReasonText.trim() : selectedReason;
    onConfirm(finalReason);
    
    // Reset for next use
    setSelectedReason('');
    setOtherReasonText('');
  };

  const handleCancel = () => {
    setSelectedReason('');
    setOtherReasonText('');
    onOpenChange(false);
  };

  const isConfirmDisabled = !selectedReason || (selectedReason === 'Other' && !otherReasonText.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-4">
          <div className="p-4 bg-muted/50 rounded-lg border">
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>

          <div className="space-y-3">
            <Label className="text-base font-semibold">Select Excuse Reason:</Label>
            <RadioGroup value={selectedReason} onValueChange={setSelectedReason}>
              <div className="flex items-center space-x-2 p-3 rounded-lg border hover:bg-accent transition-colors">
                <RadioGroupItem value="Participant" id="participant" />
                <Label htmlFor="participant" className="cursor-pointer flex-1 font-normal">
                  Participant
                </Label>
              </div>
              
              <div className="flex items-center space-x-2 p-3 rounded-lg border hover:bg-accent transition-colors">
                <RadioGroupItem value="Player" id="player" />
                <Label htmlFor="player" className="cursor-pointer flex-1 font-normal">
                  Player
                </Label>
              </div>
              
              <div className="flex items-center space-x-2 p-3 rounded-lg border hover:bg-accent transition-colors">
                <RadioGroupItem value="Medical" id="medical" />
                <Label htmlFor="medical" className="cursor-pointer flex-1 font-normal">
                  Medical
                </Label>
              </div>
              
              <div className="flex items-center space-x-2 p-3 rounded-lg border hover:bg-accent transition-colors">
                <RadioGroupItem value="Officer" id="officer" />
                <Label htmlFor="officer" className="cursor-pointer flex-1 font-normal">
                  Officer
                </Label>
              </div>
              
              <div className="flex items-center space-x-2 p-3 rounded-lg border hover:bg-accent transition-colors">
                <RadioGroupItem value="Other" id="other" />
                <Label htmlFor="other" className="cursor-pointer flex-1 font-normal">
                  Other
                </Label>
              </div>
            </RadioGroup>

            {selectedReason === 'Other' && (
              <div className="mt-3 space-y-2">
                <Label htmlFor="otherReason">Please specify:</Label>
                <Textarea
                  id="otherReason"
                  placeholder="Enter the reason for excuse..."
                  value={otherReasonText}
                  onChange={(e) => setOtherReasonText(e.target.value)}
                  rows={3}
                  className="resize-none"
                />
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleCancel}>
            Cancel
          </Button>
          <Button 
            onClick={handleConfirm} 
            disabled={isConfirmDisabled}
            className="bg-blue-600 hover:bg-blue-700"
          >
            {confirmButtonText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
