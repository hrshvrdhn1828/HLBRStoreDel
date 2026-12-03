import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || 'ap-south-1',
});

export const ddb = DynamoDBDocumentClient.from(client, {
  marshallOptions: { removeUndefinedValues: true },
});

export const ORDERS_STORE_INDEX = 'storeId-createdAt-index';

// Shares the orders table with the HLBRStore storefront app — this app only
// reads/writes orders and its own rider accounts, never users/products.
export const TABLES = {
  ORDERS: process.env.DYNAMODB_ORDERS_TABLE || 'hlbr_store_orders',
  DEL_EXECUTIVES: process.env.DYNAMODB_DEL_EXECUTIVES_TABLE || 'hlbr_store_del_executives',
  // Owned by the storefront / Coord; only this store's floorAllotment is read.
  STORES: process.env.DYNAMODB_STORES_TABLE || 'sperdy_stores',
  // Written by HLBRStoreAdmin's rider-incentives Lambda; read-only here.
  INCENTIVES: process.env.DYNAMODB_DEL_EX_INCENTIVES_TABLE || 'sperdy_del_executives_incentives',
};
