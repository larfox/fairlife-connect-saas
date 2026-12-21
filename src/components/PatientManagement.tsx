import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Users, UserCheck } from "lucide-react";
import PatientsManager from "@/components/patient/PatientsManager";
import PatientHistory from "@/components/patient/PatientHistory";

interface PatientManagementProps {
  selectedEventId?: string;
  activeTab?: string;
  onTabChange?: (value: string) => void;
}

const PatientManagement = ({ selectedEventId, activeTab: controlledActiveTab, onTabChange }: PatientManagementProps) => {
  const [internalActiveTab, setInternalActiveTab] = useState("registry");
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const handleTabChange = onTabChange ?? setInternalActiveTab;

  return (
    <div className="bg-background">
      <div className="w-full px-3 py-4 md:px-4">
        <div className="mb-4 flex items-center gap-3">
          <div className="bg-gradient-primary p-2 rounded-lg">
            <Users className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Patient Management</h1>
            <p className="text-sm text-muted-foreground">
              Manage patient records and medical information for your health fair
            </p>
          </div>
        </div>

        <Card className="shadow-card">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="bg-gradient-primary/10 p-2 rounded-lg">
                <UserCheck className="h-5 w-5 text-primary" />
              </div>
              <div>
                <CardTitle className="text-xl">Patient Management System</CardTitle>
                <CardDescription>Comprehensive patient information and history management</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
              <TabsContent value="registry" className="mt-0">
                <PatientsManager selectedEventId={selectedEventId} />
              </TabsContent>
              <TabsContent value="history" className="mt-0">
                <PatientHistory selectedEventId={selectedEventId} />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default PatientManagement;
