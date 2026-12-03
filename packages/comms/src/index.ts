// @vcs/comms — truyền thông M4 (OPC UA / Modbus TCP).
// P4.2: chỉ Modbus codec + server + mapping/CSV/lock (OPC UA ở P4.4).
// P4.3: thêm Modbus client + adapter ngoài + fake PLC (fixture test vòng kín).
// P4.4: thêm OPC UA server + PKI (node-opcua).
// P4.5: thêm OPC UA client adapter + fake PLC (fixture test vòng kín).
// P5.5: thêm S7 codec + client (server + adapter ở các commit sau).

export * from './s7/codec.js';
export * from './s7/errors.js';
export * from './s7/client.js';
export * from './s7/mapping.js';
export * from './s7/server.js';

export * from './modbus/codec.js';
export * from './modbus/config.js';
export * from './modbus/csv.js';
export * from './modbus/encoding.js';
export * from './modbus/errors.js';
export * from './modbus/lock.js';
export * from './modbus/mapping.js';
export * from './modbus/server.js';
export * from './modbus/client.js';
export * from './modbus/adapter.js';
export * from './modbus/fake-plc-modbus.js';
export * from './posix-path.js';
export * from './external/adapter.js';
export * from './external/extension.js';
export * from './external/introspection-cache.js';
export * from './plcsim/vbp.js';
export * from './plcsim/bridge-client.js';
export * from './plcsim/io-image.js';
export * from './plcsim/adapter.js';
export * from './opcua/config.js';
export * from './opcua/mapping.js';
export * from './opcua/nodeid.js';
export * from './opcua/pki.js';
export * from './opcua/server.js';
export * from './gateway/log.js';
export * from './gateway/manager.js';
export * from './opcua/compat.js';
export * from './opcua/adapter.js';
export * from './opcua/fake-plc-opcua.js';
