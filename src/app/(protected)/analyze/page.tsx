import AnalyzeClientForm from "@/components/AnalyzeClientForm"

export default function AnalyzePage() {
  return <AnalyzeClientForm redactionPolicy={process.env.LOG_IP_REDACTION || "full"} />
}
