import { useState } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MapPin, Stethoscope, Heart, Shield, Building, UserCheck, Users } from "lucide-react";
import LocationsManager from "@/components/foundation/LocationsManager";
import ServicesManager from "@/components/foundation/ServicesManager";
import DoctorsManager from "@/components/foundation/DoctorsManager";
import NursesManager from "@/components/foundation/NursesManager";
import StaffManager from "@/components/foundation/StaffManager";
import RegistrationManager from "@/components/foundation/RegistrationManager";

interface FoundationManagementProps {
  activeTab?: string;
  onTabChange?: (value: string) => void;
}

const FoundationManagement = ({ activeTab: controlledActiveTab, onTabChange }: FoundationManagementProps) => {
  const [internalActiveTab, setInternalActiveTab] = useState("locations");
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const handleTabChange = onTabChange ?? setInternalActiveTab;

  const tabs = [
    {
      id: "locations",
      label: "Locations",
      icon: MapPin,
      description: "Manage health fair venues and locations",
      component: LocationsManager
    },
    {
      id: "services",
      label: "Services",
      icon: Heart,
      description: "Configure available health services",
      component: ServicesManager
    },
    {
      id: "doctors",
      label: "Doctors",
      icon: Stethoscope,
      description: "Manage healthcare provider profiles",
      component: DoctorsManager
    },
    {
      id: "nurses",
      label: "Nurses",
      icon: Shield,
      description: "Manage nursing staff profiles",
      component: NursesManager
    },
    {
      id: "registration",
      label: "Registration",
      icon: UserCheck,
      description: "Register staff from signup pool",
      component: RegistrationManager
    },
    {
      id: "admin",
      label: "Admin",
      icon: UserCheck,
      description: "Manage administrative permissions and roles",
      component: StaffManager
    },
    {
      id: "security",
      label: "Security",
      icon: Users,
      description: "Manage staff access and security permissions",
      component: StaffManager
    }
  ];

  return (
    <div className="bg-background">
      <div className="w-full px-3 py-4 md:px-4">
        <div className="mb-4 flex items-center gap-3">
          <div className="bg-gradient-primary p-2 rounded-lg">
            <Building className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Foundation Management</h1>
            <p className="text-sm text-muted-foreground">
              Configure the core entities for your health fair system
            </p>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4">
          {tabs.map((tab) => {
            const Component = tab.component;
            return (
              <TabsContent key={tab.id} value={tab.id} className="mt-0 space-y-4">
                <Card className="shadow-card">
                  <CardHeader>
                    <div className="flex items-center gap-3">
                      <div className="bg-gradient-primary/10 p-2 rounded-lg">
                        <tab.icon className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-xl">{tab.label} Management</CardTitle>
                        <CardDescription>{tab.description}</CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Component />
                  </CardContent>
                </Card>
              </TabsContent>
            );
          })}
        </Tabs>
      </div>
    </div>
  );
};

export default FoundationManagement;
