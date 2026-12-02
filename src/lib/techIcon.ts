import {
  CircleStackIcon,
  CodeBracketIcon,
  ComputerDesktopIcon,
  CubeIcon,
  FolderIcon,
} from "@heroicons/react/24/outline";
import type { SimpleIcon } from "simple-icons";
import {
  siApachekafka,
  siElastic,
  siElasticsearch,
  siHaproxy,
  siKibana,
  siMariadb,
  siMongodb,
  siMysql,
  siNginx,
  siPostgresql,
  siRabbitmq,
  siRedis,
} from "simple-icons";

export type HeroIcon = typeof CubeIcon;

const BY_KEYWORD: [string, SimpleIcon][] = [
  ["mariadb", siMariadb],
  ["apm", siElastic],
];

const BY_TYPE: Record<string, SimpleIcon | HeroIcon> = {
  Kafka: siApachekafka,
  Nginx: siNginx,
  HAProxy: siHaproxy,
  MySql: siMysql,
  Redis: siRedis,
  RabbitMq: siRabbitmq,
  Elastic: siElasticsearch,
  Kibana: siKibana,
  MongoDb: siMongodb,
  PostgreSql: siPostgresql,
  // simple-icons ships no logo for these.
  SqlServer: CircleStackIcon,
  Oracle: CircleStackIcon,
  Sftp: FolderIcon,
  Frontend: ComputerDesktopIcon,
  Backend: CodeBracketIcon,
};

export function techIcon(type: string, name: string): SimpleIcon | HeroIcon {
  const lowerName = name.toLowerCase();
  const keyword = BY_KEYWORD.find(([word]) => lowerName.includes(word));
  if (keyword) return keyword[1];
  return Object.hasOwn(BY_TYPE, type) ? BY_TYPE[type] : CubeIcon;
}
