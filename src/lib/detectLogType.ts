export function detectLogType(log: string): string {

const sample = log.slice(0, 3000).toLowerCase()

if (sample.includes("nginx") || sample.includes("upstream") || sample.includes("http/1.1")) {
return "nginx"
}

if (sample.includes("apache") || sample.includes("mod_ssl")) {
return "apache"
}

if (sample.includes("kubelet") || sample.includes("pod") || sample.includes("containerd")) {
return "kubernetes"
}

if (sample.includes("docker") || sample.includes("container")) {
return "docker"
}

if (sample.includes("systemd") || sample.includes("kernel") || sample.includes("syslog")) {
return "linux_syslog"
}

if (sample.includes("event id") || sample.includes("microsoft-windows")) {
return "windows_event"
}

if (sample.includes("postgres") || sample.includes("pg_")) {
return "postgresql"
}

if (sample.includes("mysql") || sample.includes("innodb")) {
return "mysql"
}

if (sample.includes("redis")) {
return "redis"
}

if (sample.includes("mongodb")) {
return "mongodb"
}

return "unknown"
}